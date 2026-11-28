pub const HEADER_LEN: usize = 128;
pub const MAGIC: [u8; 4] = *b"VENC";
pub const FORMAT_VERSION: u32 = 1;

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

#[derive(Debug)]
pub enum EncoderError {
    Generic,
    InvalidFile,
}

impl std::fmt::Display for EncoderError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Generic encoder error")
    }
}

impl std::error::Error for EncoderError {}