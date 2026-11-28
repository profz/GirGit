pub const HEADER_LEN: usize = 128;
pub const MAGIC: [u8; 4] = *b"VENC";
pub const FORMAT_VERSION: u32 = 1;
pub const DEFAULT_WIDTH: u32 = 1280;
pub const DEFAULT_HEIGHT: u32 = 720;
pub const DEFAULT_CRF: u32 = 0; // lossless
pub const DEFAULT_PIX_FMT: &str = "rgb24";

use thiserror::Error;
use serde::{Serialize, Deserialize};

/// Decoded data structure.
#[derive(Debug, Clone)]
pub struct DecodedData {
    pub frame_w: u32,
    pub frame_h: u32,
    pub file_name: String,
    pub pixel_data: Vec<u8>, // R,G,B interleaved, includes row 0 zeros
}

impl DecodedData {
    /// Total bytes expected for pixel data (including row 0 zeros).
    pub fn pixel_data_len(&self) -> usize {
        (self.frame_h as usize) * (self.frame_w as usize) * 3
    }
}

/// Total capacity of a frame (including row 0 reserved for header).
/// Row 0 is reserved on every frame, so usable payload is:
/// `(frame_w * (frame_h - 1)) * 3` bytes.
pub fn frame_capacity(frame_w: u32, frame_h: u32) -> usize {
    (frame_w as usize) * ((frame_h as usize) - 1) * 3
}

/// Encode configuration.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct EncodeConfig {
    pub frame_w: u32,          // default 1280
    pub frame_h: u32,          // default 720
    pub crf: u32,              // ffmpeg crf, default 0 (lossless)
    pub fps: u32,              // default 30
    pub pix_fmt: String,       // default "rgb24" or "yuv444p"
    pub file_name: [u8; 64],
}

impl EncodeConfig {
    /// Create a new configuration.
    pub fn new(frame_w: u32, frame_h: u32, crf: u32, fps: u32, file_name: &str, pix_fmt: &str) -> Self {
        let mut buf = [0u8; 64];
        let name_bytes = file_name.as_bytes();
        let len = std::cmp::min(name_bytes.len(), 64);
        buf[..len].copy_from_slice(name_bytes);
        EncodeConfig {
            frame_w,
            frame_h,
            crf,
            fps,
            pix_fmt: pix_fmt.to_string(),
            file_name: buf,
        }
    }

    /// Convenience for default configuration.
    pub fn default() -> Self {
        EncodeConfig {
            frame_w: DEFAULT_WIDTH,
            frame_h: DEFAULT_HEIGHT,
            crf: DEFAULT_CRF,
            fps: 30,
            pix_fmt: DEFAULT_PIX_FMT.to_string(),
            file_name: [0; 64],
        }
    }
}

#[derive(Debug)]
pub enum EncodeError {
    Generic,
    InvalidFile,
}

impl std::fmt::Display for EncodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Generic encoder error")
    }
}

impl std::error::Error for EncodeError {}

/// Decoder error types.
#[derive(Debug, Error)]
pub enum DecodeError {
    #[error("invalid file: {0}")]
    InvalidFile(String),        // bad magic/version/size/sha256
    #[error("unsupported format: {0}")]
    UnsupportedFormat(String),  // not a readable video, wrong dimensions
    #[error("ffmpeg failed: {0}")]
    Ffmpeg(String),             // ffmpeg/ffprobe missing or non-zero exit
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}