use std::io;
use std::io::Cursor;
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;

pub const HEADER_LEN: usize = 128;

pub struct EncoderConfig {
    pub width: u32,
    pub height: u32,
    pub crf: u32,
    pub fps: u32,
    pub file_name: [u8; 64],
}

impl EncoderConfig {
    pub fn new(width: u32, height: u32, crf: u32, fps: u32, file_name: &str) -> Self {
        let mut buf = [0u8; 64];
        let name_bytes = file_name.as_bytes();
        let len = std::cmp::min(name_bytes.len(), 64);
        buf[..len].copy_from_slice(name_bytes);
        EncoderConfig {
            width,
            height,
            crf,
            fps,
            file_name: buf,
        }
    }
}

pub fn encode(config: &EncoderConfig, input: &[u8]) -> Result<Vec<u8>, String> {
    // Validate configuration
    if config.width == 0 || config.height == 0 {
        return Err("Invalid dimensions".into());
    }
    if config.crf == 0 || config.fps == 0 {
        return Err("Invalid crf or fps".into());
    }

    // Compute SHA256 of the input
    let mut hasher = Sha256::new();
    hasher.update(input);
    let hash = hasher.finalize();

    // Write input to a temporary file (required for ffmpeg later)
    let mut temp_input = match NamedTempFile::new() {
        Ok(file) => file,
        Err(e) => return Err(e.to_string()),
    };
    if let Err(e) = io::copy(&mut Cursor::new(input), &mut temp_input) {
        return Err(e.to_string());
    }
    // _input_path is kept for potential ffmpeg usage; not used further in this stub

    // Build the 128-byte header
    let mut encoded = Vec::with_capacity(128 + (config.width as usize) * (config.height as usize) * 3);

    // 0-3: magic b"VENC"
    encoded.extend_from_slice(b"VENC");
    // 4-7: version u32 (little-endian)
    encoded.extend_from_slice(&u32::to_le_bytes(1));
    // 8-15: width u32
    encoded.extend_from_slice(&config.width.to_le_bytes());
    // 16-19: height u32
    encoded.extend_from_slice(&config.height.to_le_bytes());
    // 20-19: crf u32
    encoded.extend_from_slice(&config.crf.to_le_bytes());
    // 24-27: fps u32
    encoded.extend_from_slice(&config.fps.to_le_bytes());
    // 24-63: file_name (64 bytes), padded with zeros
    for &b in &config.file_name {
        encoded.push(b);
    }
    // 64-95: SHA256 digest (first 32 bytes)
    encoded.extend_from_slice(&hash[..32]);
    // 96-127: reserved (32 bytes of zeros)
    encoded.resize(128, 0);

    // Prepare pixel data
    let row_bytes = config.width as usize * 3; // 3 bytes per pixel
    let total_pixels = (config.height as usize) * (config.width as usize);
    let mut pixel_data = Vec::with_capacity(total_pixels * 3);

    // Row 0 must be all zeros (reserved)
    pixel_data.extend_from_slice(&vec![0u8; row_bytes]);

    // Fill remaining rows with a simple pattern (R = index % 256, G = index / 256 % 256, B = 128)
    for row_idx in 1..config.height {
        let row_start = (row_idx as usize) * row_bytes;
        for col in 0..config.width {
            let val = col as u8; // R
            let g_val = ((val.wrapping_add(80)) as u32) % 256;
            pixel_data.push(val);
            pixel_data.push(g_val as u8);
            pixel_data.push(128); // B constant
        }
    }

    // Append pixel data to encoded vector
    encoded.append(&mut pixel_data);

    Ok(encoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encode_basic() {
        let cfg = EncoderConfig::new(10, 10, 23, 30, "test.ppm");
        let input = vec![0u8; 100]; // dummy input
        let result = encode(&cfg, &input).expect("encode should work");
        assert_eq!(result.len(), HEADER_LEN + cfg.width as usize * cfg.height as usize * 3);
        // Verify header magic
        assert_eq!(&result[0..4], b"VENC");
        // Verify width/height
        assert_eq!(u32::from_le_bytes(result[8..12].try_into().unwrap()), cfg.width);
        assert_eq!(u32::from_le_bytes(result[12..16].try_into().unwrap()), cfg.height);
    }

    #[test]
    fn test_encode_invalid_config() {
        let cfg = EncoderConfig::new(0, 10, 23, 30, "test");
        let input: Vec<u8> = vec![0u8; 1];
        let err: String = encode(&cfg, &input).unwrap_err();
        assert_eq!(err, "Invalid dimensions");
    }
}