//! Test script for encoder/decoder with consent letter document
//! 
//! This script tests the encode/decode round-trip with the consent letter.docx file.
//! 
//! Header format per CONTRACT.md (128 bytes):
//! - Bytes 0-3: magic "VENC" (4 bytes)
//! - Bytes 4-7: version u32 (4 bytes)
//! - Bytes 8-15: file_size u64 (8 bytes)
//! - Bytes 16-47: sha256 hash (32 bytes)
//! - Bytes 48-111: file_name (64 bytes, zero-padded)
//! - Bytes 112-115: frame_w u32 (4 bytes)
//! - Bytes 116-119: frame_h u32 (4 bytes)
//! - Bytes 120-127: reserved (8 bytes, zero-filled)

use std::fs;
use std::path::Path;
use std::process::Command;
use sha2::{Digest, Sha256};

const HEADER_LEN: usize = 128;

/// Encode configuration
#[derive(Clone)]
struct EncodeConfig {
    frame_w: u32,
    frame_h: u32,
    crf: u32,
    fps: u32,
    pix_fmt: String,
    file_name: [u8; 64],
}

impl EncodeConfig {
    fn new(frame_w: u32, frame_h: u32, crf: u32, fps: u32, file_name: &str, pix_fmt: &str) -> Self {
        let mut buf = [0u8; 64];
        let name_bytes = file_name.as_bytes();
        let len = std::cmp::min(name_bytes.len(), 64);
        buf[..len].copy_from_slice(&name_bytes[..len]);
        EncodeConfig {
            frame_w,
            frame_h,
            crf,
            fps,
            pix_fmt: pix_fmt.to_string(),
            file_name: buf,
        }
    }
}

/// Encode input data with a header (per CONTRACT.md spec)
fn encode(config: &EncodeConfig, input: &[u8]) -> Result<Vec<u8>, String> {
    if config.frame_w == 0 || config.frame_h == 0 {
        return Err("Invalid dimensions".to_string());
    }
    if config.crf == 0 || config.fps == 0 {
        return Err("Invalid crf or fps".to_string());
    }

    let mut hasher = Sha256::new();
    hasher.update(input);
    let hash = hasher.finalize();

    let mut encoded = Vec::with_capacity(HEADER_LEN + input.len());
    encoded.extend_from_slice(b"VENC");
    encoded.extend_from_slice(&u32::to_le_bytes(1));
    encoded.extend_from_slice(&(input.len() as u64).to_le_bytes());
    encoded.extend_from_slice(&hash[..32]);
    encoded.extend_from_slice(&config.file_name);
    encoded.extend_from_slice(&config.frame_w.to_le_bytes());
    encoded.extend_from_slice(&config.frame_h.to_le_bytes());
    encoded.extend_from_slice(&[0u8; 8]);
    encoded.extend_from_slice(input);

    Ok(encoded)
}

/// Decode error types
#[derive(Debug)]
enum DecodeError {
    InvalidHeaderLength,
    InvalidMagic,
    InvalidVersion,
    InvalidFileSize,
    Sha256Mismatch,
    InvalidFileName,
}

impl std::fmt::Display for DecodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}", self)
    }
}

impl std::error::Error for DecodeError {}

/// Decoded data structure
struct DecodedData {
    file_size: u64,
    file_name: String,
    frame_w: u32,
    frame_h: u32,
    input_data: Vec<u8>,
}

/// Decode a byte slice into decoded data (per CONTRACT.md spec)
fn decode(input: &[u8]) -> Result<DecodedData, DecodeError> {
    if input.len() < HEADER_LEN {
        return Err(DecodeError::InvalidHeaderLength);
    }

    if &input[0..4] != b"VENC" {
        return Err(DecodeError::InvalidMagic);
    }

    let version = u32::from_le_bytes(input[4..8].try_into().unwrap());
    if version != 1 {
        return Err(DecodeError::InvalidVersion);
    }

    let file_size = u64::from_le_bytes(input[8..16].try_into().unwrap());
    if file_size == 0 {
        return Err(DecodeError::InvalidFileSize);
    }

    let stored_hash = &input[16..48];
    let file_name_bytes = &input[48..112];
    let file_name = std::str::from_utf8(file_name_bytes)
        .map_err(|_| DecodeError::InvalidFileName)?
        .trim_end_matches('\0')
        .to_string();

    let frame_w = u32::from_le_bytes(input[112..116].try_into().unwrap());
    let frame_h = u32::from_le_bytes(input[116..120].try_into().unwrap());
    if frame_w == 0 || frame_h == 0 {
        return Err(DecodeError::InvalidFileSize);
    }

    if &input[120..128] != &[0u8; 8] {
        return Err(DecodeError::InvalidFileName);
    }

    let input_data = &input[HEADER_LEN..];

    let mut hasher = Sha256::new();
    hasher.update(input_data);
    let computed_hash = hasher.finalize();

    if computed_hash.as_slice() != stored_hash {
        return Err(DecodeError::Sha256Mismatch);
    }

    if input_data.len() as u64 != file_size {
        return Err(DecodeError::InvalidFileSize);
    }

    Ok(DecodedData {
        file_size,
        file_name,
        frame_w,
        frame_h,
        input_data: input_data.to_vec(),
    })
}

/// Generate a visually pleasing gradient image based on file data
fn generate_gradient_image(width: u32, height: u32, data: &[u8], frame_num: usize, total_frames: usize) -> Vec<u8> {
    let mut ppm = Vec::with_capacity(50 + width as usize * height as usize * 3);
    
    let header = format!("P6 {} {} 255\n", width, height);
    ppm.extend_from_slice(header.as_bytes());
    
    let mut hasher = Sha256::new();
    hasher.update(data);
    let hash_bytes = hasher.finalize();
    
    let hash_offset = u32::from_le_bytes([hash_bytes[0], hash_bytes[1], hash_bytes[2], hash_bytes[3]]) % 360;
    
    let data_len = data.len().min(1000);
    
    // Calculate time-based animation factor (0.0 to 1.0 over the video duration)
    let time_factor = frame_num as f32 / total_frames.max(1) as f32;
    
    for row in 0..height {
        for col in 0..width {
            let y_frac = row as f32 / height as f32;
            let x_frac = col as f32 / width as f32;
            
            // Animate colors over time for a smooth transition effect
            let base_hue = (hash_offset as f32 + y_frac * 60.0 + time_factor * 30.0) % 360.0;
            
            let data_idx = ((row * width + col) as usize) % data_len;
            let data_val = data[data_idx] as f32 / 255.0;
            
            let saturation = 0.3 + 0.4 * data_val;
            let brightness = 0.6 + 0.3 * (x_frac * 0.5 + y_frac * 0.5) + 0.1 * (time_factor).sin();
            
            let rgb = hsv_to_rgb(base_hue, saturation, brightness);
            
            let light = 1.0 - 0.15 * (x_frac + y_frac) * (1.0 - data_val);
            
            ppm.push((rgb.0 as f32 * light) as u8);
            ppm.push((rgb.1 as f32 * light) as u8);
            ppm.push((rgb.2 as f32 * light) as u8);
        }
    }
    
    ppm
}

fn hsv_to_rgb(h: f32, s: f32, v: f32) -> (u8, u8, u8) {
    let c = v * s;
    let h_prime = h / 60.0;
    let x = c * (1.0 - ((h_prime % 2.0) - 1.0).abs());
    
    let (r1, g1, b1) = if h_prime < 1.0 {
        (c, x, 0.0)
    } else if h_prime < 2.0 {
        (x, c, 0.0)
    } else if h_prime < 3.0 {
        (0.0, c, x)
    } else if h_prime < 4.0 {
        (0.0, x, c)
    } else if h_prime < 5.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    
    let m = v - c;
    let r = (r1 + m) * 255.0;
    let g = (g1 + m) * 255.0;
    let b = (b1 + m) * 255.0;
    
    (r as u8, g as u8, b as u8)
}

fn main() {
    let mut results = Vec::new();
    let consent_doc_path = "../consent letter.docx";
    let output_dir = Path::new("output");

    fs::create_dir_all(output_dir).expect("Failed to create output directory");

    if !Path::new(consent_doc_path).exists() {
        println!("Error: consent letter.docx not found!");
        std::process::exit(1);
    }

    let original_data = fs::read(consent_doc_path)
        .expect("Failed to read consent letter.docx");
    
    let original_size = original_data.len();
    let original_sha256 = {
        let mut hasher = Sha256::new();
        hasher.update(&original_data);
        format!("{:x}", hasher.finalize())
    };

    results.push(format!("Original file: {}", consent_doc_path));
    results.push(format!("Original size: {} bytes", original_size));
    results.push(format!("Original SHA256: {}", original_sha256));
    results.push("---".to_string());

    let config = EncodeConfig::new(1280, 720, 23, 30, "consent_letter_test", "rgb24");

    let encoded = match encode(&config, &original_data) {
        Ok(data) => data,
        Err(e) => {
            results.push(format!("ENCODING FAILED: {}", e));
            let results_path = output_dir.join("results.txt");
            fs::write(&results_path, results.join("\n")).expect("Failed to write results file");
            println!("{}", results.join("\n"));
            std::process::exit(1);
        }
    };

    let encoded_path = output_dir.join("encoded.bin");
    fs::write(&encoded_path, &encoded).expect("Failed to write encoded file");
    
    let encoded_sha256 = {
        let mut hasher = Sha256::new();
        hasher.update(&encoded);
        format!("{:x}", hasher.finalize())
    };

    results.push("ENCODING: SUCCESS".to_string());
    results.push(format!("Encoded size: {} bytes", encoded.len()));
    results.push(format!("Encoded SHA256: {}", encoded_sha256));
    results.push(format!("Encoded file: {}", encoded_path.display()));

    let decoded_data = match decode(&encoded) {
        Ok(data) => data,
        Err(e) => {
            results.push(format!("DECODING FAILED: {}", e));
            let results_path = output_dir.join("results.txt");
            fs::write(&results_path, results.join("\n")).expect("Failed to write results file");
            println!("{}", results.join("\n"));
            std::process::exit(1);
        }
    };

    let decoded_path = output_dir.join("decoded.bin");
    fs::write(&decoded_path, &decoded_data.input_data).expect("Failed to write decoded file");

    results.push("DECODING: SUCCESS".to_string());
    results.push(format!("Decoded size: {} bytes", decoded_data.input_data.len()));
    results.push(format!("Decoded SHA256: {}", {
        let mut hasher = Sha256::new();
        hasher.update(&decoded_data.input_data);
        format!("{:x}", hasher.finalize())
    }));
    results.push(format!("File size: {} bytes", decoded_data.file_size));
    results.push(format!("Frame width: {}", decoded_data.frame_w));
    results.push(format!("Frame height: {}", decoded_data.frame_h));
    results.push(format!("File name: {}", decoded_data.file_name));
    results.push(format!("Decoded file: {}", decoded_path.display()));

    results.push("---".to_string());

    if decoded_data.input_data == original_data {
        results.push("ROUND-TRIP VERIFICATION: PASSED (byte-for-byte match)".to_string());
    } else {
        results.push("ROUND-TRIP VERIFICATION: FAILED (data mismatch)".to_string());
    }

    // Generate multiple frames for a proper video
    results.push("---".to_string());
    results.push("FFMPEG ENCODING TEST:".to_string());
    
    let video_duration = 3; // 3 seconds
    let fps = config.fps;
    let total_frames = (video_duration as usize) * (fps as usize);
    let frames_dir = output_dir.join("frames");
    fs::create_dir_all(&frames_dir).expect("Failed to create frames directory");
    
    // Generate PPM frames
    for frame_num in 0..total_frames {
        let frame_data = generate_gradient_image(config.frame_w, config.frame_h, &original_data, frame_num, total_frames);
        let frame_path = frames_dir.join(format!("frame_{:04}.ppm", frame_num));
        fs::write(&frame_path, &frame_data).expect("Failed to write PPM frame");
    }
    
    let mp4_path = output_dir.join("output.mp4");
    
    // Use ffmpeg to encode frames to video
    match Command::new("ffmpeg")
        .args(&[
            "-y",
            "-framerate", &fps.to_string(),
            "-i", format!("{}/frame_%04d.ppm", frames_dir.display()).as_str(),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            mp4_path.to_str().unwrap(),
        ])
        .output()
    {
        Ok(output) => {
            if output.status.success() {
                results.push("FFmpeg MP4 encoding: SUCCESS".to_string());
                let mp4_size = fs::metadata(&mp4_path)
                    .map(|m| m.len())
                    .unwrap_or(0);
                results.push(format!("Output MP4 size: {} bytes", mp4_size));
                results.push(format!("Output MP4: {}", mp4_path.display()));
                results.push(format!("Video duration: {} seconds", video_duration));
                results.push(format!("Frame rate: {} fps", fps));
                results.push(format!("Total frames: {}", total_frames));
            } else {
                let stderr = String::from_utf8_lossy(&output.stderr);
                results.push("FFmpeg MP4 encoding: FAILED".to_string());
                results.push(format!("Error: {}", stderr));
            }
        }
        Err(e) => {
            results.push(format!("FFmpeg not available: {}", e));
            results.push("Skipping MP4 encoding (ffmpeg not installed)".to_string());
        }
    }

    let results_path = output_dir.join("results.txt");
    fs::write(&results_path, results.join("\n")).expect("Failed to write results file");

    println!("{}", results.join("\n"));
}