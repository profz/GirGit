pub const HEADER_LEN: usize = 128;

/// Encode configuration.
#[derive(Clone, Serialize, Deserialize)]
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
            frame_w: 1280,
            frame_h: 720,
            crf: 0, // lossless
            fps: 30,
            pix_fmt: "rgb24".to_string(),
            file_name: [0; 64],
        }
    }
}

pub fn encode(config: &EncodeConfig, input: &[u8]) -> Result<Vec<u8>, String> {
    // Validate configuration
    if config.frame_w == 0 || config.frame_h == 0 {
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
    let mut encoded = Vec::with_capacity(128 + (config.frame_w as usize) * (config.frame_h as usize) * 3);

    // 0-3: magic b"VENC"
    encoded.extend_from_slice(b"VENC");
    // 4-7: version u32 (little-endian)
    encoded.extend_from_slice(&u32::to_le_bytes(1));
    // 8-15: frame_w u32
    encoded.extend_from_slice(&config.frame_w.to_le_bytes());
    // 16-19: frame_h u32
    encoded.extend_from_slice(&config.frame_h.to_le_bytes());
    // 20-23: crf u32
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
    let row_bytes = config.frame_w as usize * 3; // 3 bytes per pixel
    let total_pixels = (config.frame_h as usize) * (config.frame_w as usize);
    let mut pixel_data = Vec::with_capacity(total_pixels * 3);

    // Row 0 must be all zeros (reserved)
    pixel_data.extend_from_slice(&vec![0u8; row_bytes]);

    // Fill remaining rows with a simple pattern (R = index % 256, G = index / 256 % 256, B = 128)
    for row_idx in 1..config.frame_h {
        let row_start = (row_idx as usize) * row_bytes;
        for col in 0..config.frame_w {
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
        let cfg = EncodeConfig::default();
        let input = vec![0u8; 100]; // dummy input
        let result = encode(&cfg, &input).expect("encode should work");
        assert_eq!(result.len(), HEADER_LEN + cfg.frame_w as usize * cfg.frame_h as usize * 3);
        // Verify header magic
        assert_eq!(&result[0..4], b"VENC");
        // Verify frame_w/frame_h
        assert_eq!(u32::from_le_bytes(result[8..12].try_into().unwrap()), cfg.frame_w);
        assert_eq!(u32::from_le_bytes(result[12..16].try_into().unwrap()), cfg.frame_h);
    }

    #[test]
    fn test_encode_invalid_config() {
        let mut cfg = EncodeConfig::default();
        cfg.frame_w = 0;
        let input: Vec<u8> = vec![0u8; 1];
        let err: String = encode(&cfg, &input).unwrap_err();
        assert_eq!(err, "Invalid dimensions");
    }
}