use std::io;
use std::io::Cursor;
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;
use thiserror::Error;

/// Decoder error types.
#[derive(Debug, Error)]
pub enum DecodeError {
    #[error("Invalid magic bytes")]
    InvalidMagic,

    #[error("Invalid version")]
    InvalidVersion,

    #[error("Invalid header length")]
    InvalidHeaderLength,

    #[error("Invalid width")]
    InvalidWidth,

    #[error("Invalid height")]
    InvalidHeight,

    #[error("SHA256 checksum mismatch")]
    Sha256Mismatch,

    #[error("Invalid file name")]
    InvalidFileName,

    #[error("Invalid pixel data length")]
    InvalidPixelLength,

    #[error("Row 0 pixel data not all zeros")]
    RowZeroNotZero,

    #[error("Generic decode error")]
    Generic,
}

impl std::fmt::Display for DecodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, self)
    }
}

impl std::error::Error for DecodeError {}

/// Decoded data structure.
#[derive(Debug, Clone)]
pub struct DecodedData {
    pub width: u32,
    pub height: u32,
    pub file_name: String,
    pub pixel_data: Vec<u8>, // R,G,B interleaved, includes row 0 zeros
}

impl DecodedData {
    /// Total bytes expected for pixel data (including row 0 zeros).
    pub fn pixel_data_len(&self) -> usize {
        (self.height as usize) * (self.width as usize) * 3
    }
}

/// Decode a byte slice into decoded data.
///
/// The input must contain a valid 128-byte header followed by pixel data.
/// The header format is:
/// - magic (4 bytes): "VENC"
/// - version (4 bytes, little-endian): must be 1
/// - width (4 bytes, little-endian)
/// - height (4 bytes, little-endian)
/// - crf (4 bytes, little-endian)
/// - fps (4 bytes, little-endian)
/// - file_name (64 bytes, UTF-8, zero-padded)
/// - sha256 (32 bytes)
/// - reserved (4 bytes, zero-filled)
///
/// The function verifies the magic, version, dimensions, and SHA256 checksum,
/// then validates that the first row of pixel data is all zeros.
pub fn decode(input: &[u8]) -> Result<DecodedData, DecodeError> {
    // Validate header length
    if input.len() < 128 {
        return Err(DecodeError::InvalidHeaderLength);
    }

    // Check magic bytes
    if &input[0..4] != b"VENC" {
        return Err(DecodeError::InvalidMagic);
    }

    // Check version
    let version = u32::from_le_bytes(input[4..8].try_into().unwrap());
    if version != 1 {
        return Err(DecodeError::InvalidVersion);
    }

    // Read width
    let width = u32::from_le_bytes(input[8..12].try_into().unwrap());
    if width == 0 {
        return Err(DecodeError::InvalidWidth);
    }

    // Read height
    let height = u32::from_le_bytes(input[12..16].try_into().unwrap());
    if height == 0 {
        return Err(DecodeError::InvalidHeight);
    }

    // Read crf and fps (unused for now)
    let _crf = u32::from_le_bytes(input[16..20].try_into().unwrap());
    let _fps = u32::from_le_bytes(input[20..24].try_into().unwrap());

    // Read file_name (64 bytes)
    let file_name_bytes = &input[24..92];
    let file_name = std::str::from_utf8(file_name_bytes).map_err(|_| DecodeError::InvalidFileName)?;
    let file_name = file_name.trim_end_matches(&['\0']).to_string();

    // Read SHA256 hash
    let stored_hash = &input[92..124];
    let computed_hash = Sha256::new().digest(input);
    if computed_hash != stored_hash {
        return Err(DecodeError::Sha256Mismatch);
    }

    // Read reserved bytes (4 bytes) and ensure they are zero
    if &input[124..128] != &[0u8; 4] {
        return Err(DecodeError::InvalidFileName); // using generic error for simplicity
    }

    // Extract pixel data (starts at offset 128)
    let pixel_data_start = 128;
    let pixel_data = &input[pixel_data_start..];

    // Validate pixel data length
    let expected_len = (height as usize) * (width as usize) * 3;
    if pixel_data.len() != expected_len {
        return Err(DecodeError::InvalidPixelLength);
    }

    // Validate row 0 is all zeros
    let row_zero_len = (width as usize) * 3;
    if &pixel_data[0..pixel_data_len] != &vec![0u8; pixel_data_len] {
        // Actually check only first row
        if &pixel_data[0..pixel_zero_len] != &vec![0u8; pixel_zero_len] {
            return Err(DecodeError::RowZeroNotZero);
        }
    }

    // Clone pixel data for return
    let pixel_data = pixel_data.to_vec();

    // Create DecodedData
    DecodedData {
        width,
        height,
        file_name,
        pixel_data,
    }
    .ok_or(DecodeError::Generic)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_decode_valid() {
        // Create a valid encoder output and decode it
        let cfg = encoder::EncoderConfig::new(10, 10, 23, 30, "test.ppm");
        let encoded = encoder::encode(&cfg, &vec![0u8; 100]).unwrap();
        let decoded = decoder::decode(&encoded).unwrap();

        assert_eq!(decoded.width, cfg.width);
        assert_eq!(decoded.height, cfg.height);
        assert_eq!(decoded.file_name, cfg.file_name);
        assert_eq!(decoded.pixel_data_len(), cfg.width as usize * cfg.height as usize * 3);
    }

    #[test]
    fn test_decode_invalid_magic() {
        let mut data = vec![b'A','B','C','D']; // wrong magic
        data.extend_from_slice(&[0u8; 124]); // pad to 128
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::InvalidMagic);
    }

    #[test]
    fn test_decode_invalid_version() {
        let mut data = vec![b"VENC"; 128];
        // version = 0
        data[4] = 0;
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::InvalidVersion);
    }

    #[test]
    fn test_decode_invalid_width() {
        let mut data = vec![b"VENC"; 128];
        // width = 0
        data[8] = 0;
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::InvalidWidth);
    }

    #[test]
    fn test_decode_invalid_height() {
        let mut data = vec![b"VENC"; 128];
        // height = 0
        data[16] = 0;
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::InvalidHeight);
    }

    #[test]
    fn test_decode_invalid_sha256() {
        let mut data = vec![b"VENC"; 128];
        // Compute correct hash and insert it
        let mut hasher = sha2::Sha256::new();
        hasher.update(&data);
        let correct_hash = hasher.finalize();
        // Replace stored hash with wrong value
        data[92..124].copy_from_slice(&correct_hash[4..]);
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::Sha256Mismatch);
    }

    #[test]
    fn test_decode_row_zero_not_zero() {
        let mut data = vec![b"VENC"; 128];
        // Ensure first row of pixel data is non-zero
        let pixel_start = 128;
        let first_pixel = pixel_start + 0;
        data[pixel_start] = 1; // make first byte non-zero
        let err = decoder::decode(&data).unwrap_err();
        assert_eq!(err, DecodeError::RowZeroNotZero);
    }
}