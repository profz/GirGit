use axum::{
    body::Body,
    extract::{DefaultBodyLimit, Multipart, Path as AxumPath, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Arc,
};
use thiserror::Error;
use tokio::sync::{RwLock, Semaphore};
use uuid::Uuid;

pub const MAGIC: [u8; 4] = *b"VENC";
pub const FORMAT_VERSION: u32 = 1;
pub const DEFAULT_WIDTH: u32 = 1280;
pub const DEFAULT_HEIGHT: u32 = 720;
pub const HEADER_LEN: usize = 128;
pub const MAX_CONCURRENT_JOBS: usize = 8;

fn max_upload_mb() -> u64 {
    std::env::var("MAX_UPLOAD_MB")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(2048)
}

fn jobs_root() -> PathBuf {
    std::env::var("JOBS_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("./jobs"))
}

#[derive(Error, Debug)]
pub enum CodecError {
    #[error("invalid file: {0}")]
    InvalidFile(String),
    #[error("encode failed: {0}")]
    EncodeFailed(String),
    #[error("decode failed: {0}")]
    DecodeFailed(String),
}

#[derive(Debug, Serialize)]
struct HealthCheckResponse {
    ok: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum JobStatus {
    Pending,
    Processing,
    Completed,
    Failed,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum JobKind {
    Encode,
    Decode,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct EncodeConfig {
    frame_w: u32,
    frame_h: u32,
    crf: u32,
    fps: u32,
    pix_fmt: String,
    #[serde(with = "file_name_serde")]
    file_name: [u8; 64],
}

mod file_name_serde {
    use serde::{Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S>(bytes: &[u8; 64], serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        bytes.as_slice().serialize(serializer)
    }

    pub fn deserialize<'de, D>(deserializer: D) -> Result<[u8; 64], D::Error>
    where
        D: Deserializer<'de>,
    {
        let vec = Vec::<u8>::deserialize(deserializer)?;
        let mut out = [0u8; 64];
        let len = vec.len().min(64);
        out[..len].copy_from_slice(&vec[..len]);
        Ok(out)
    }
}

impl Default for EncodeConfig {
    fn default() -> Self {
        Self {
            frame_w: DEFAULT_WIDTH,
            frame_h: DEFAULT_HEIGHT,
            crf: 0,
            fps: 30,
            pix_fmt: "rgb24".to_string(),
            file_name: [0u8; 64],
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct Job {
    id: String,
    kind: JobKind,
    status: JobStatus,
    file_name: String,
    file_size: u64,
    progress: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sha256: Option<String>,
    config: EncodeConfig,
    #[serde(skip)]
    output_path: PathBuf,
    created_at: String,
    updated_at: String,
}

#[derive(Clone)]
struct AppState {
    jobs: Arc<RwLock<HashMap<String, Job>>>,
    semaphore: Arc<Semaphore>,
}

fn api_error(status: StatusCode, code: &str, message: impl Into<String>) -> Response {
    let body = json!({
        "error": code,
        "message": message.into(),
        "status": status.as_u16(),
    });
    (status, Json(body)).into_response()
}

fn compute_sha256_bytes(data: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(data);
    let digest = hasher.finalize();
    let mut out = [0u8; 32];
    out.copy_from_slice(&digest);
    out
}

fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Builds the 128-byte VENC header per CONTRACT.md §4.2.
pub fn build_venc_header(
    file_size: u64,
    sha256: &[u8; 32],
    file_name: &[u8; 64],
    frame_w: u32,
    frame_h: u32,
) -> [u8; HEADER_LEN] {
    let mut header = [0u8; HEADER_LEN];
    header[0..4].copy_from_slice(&MAGIC);
    header[4..8].copy_from_slice(&FORMAT_VERSION.to_le_bytes());
    header[8..16].copy_from_slice(&file_size.to_le_bytes());
    header[16..48].copy_from_slice(sha256);
    header[48..112].copy_from_slice(file_name);
    header[112..116].copy_from_slice(&frame_w.to_le_bytes());
    header[116..120].copy_from_slice(&frame_h.to_le_bytes());
    header
}

pub struct ParsedHeader {
    pub file_size: u64,
    pub sha256: [u8; 32],
    pub file_name: String,
    pub frame_w: u32,
    pub frame_h: u32,
}

pub fn parse_venc_header(header: &[u8]) -> Result<ParsedHeader, CodecError> {
    if header.len() < HEADER_LEN {
        return Err(CodecError::InvalidFile("header shorter than 128 bytes".into()));
    }
    if &header[0..4] != &MAGIC {
        return Err(CodecError::InvalidFile("magic bytes not VENC".into()));
    }
    let version = u32::from_le_bytes(header[4..8].try_into().unwrap());
    if version != FORMAT_VERSION {
        return Err(CodecError::InvalidFile(format!(
            "unsupported version {version} (expected {FORMAT_VERSION})"
        )));
    }
    let file_size = u64::from_le_bytes(header[8..16].try_into().unwrap());
    let mut sha256 = [0u8; 32];
    sha256.copy_from_slice(&header[16..48]);

    let raw_name = &header[48..112];
    let end = raw_name.iter().position(|&b| b == 0).unwrap_or(64);
    let file_name = String::from_utf8_lossy(&raw_name[..end]).to_string();
    let frame_w = u32::from_le_bytes(header[112..116].try_into().unwrap());
    let frame_h = u32::from_le_bytes(header[116..120].try_into().unwrap());

    if frame_w < 64 || frame_h < 2 {
        return Err(CodecError::InvalidFile(format!(
            "invalid frame dimensions {frame_w}x{frame_h}"
        )));
    }

    Ok(ParsedHeader {
        file_size,
        sha256,
        file_name,
        frame_w,
        frame_h,
    })
}

/// Encodes `input_path` into a lossless RGB MP4 at `output_path` using ffmpeg.
fn encode_file_to_mp4(
    input_path: &Path,
    output_path: &Path,
    config: &EncodeConfig,
) -> Result<[u8; 32], CodecError> {
    let w = config.frame_w.max(64);
    let h = config.frame_h.max(2);
    let fps = config.fps.max(1);

    let input_bytes = fs::read(input_path)
        .map_err(|e| CodecError::EncodeFailed(format!("failed to read input: {e}")))?;
    let sha256 = compute_sha256_bytes(&input_bytes);
    let header = build_venc_header(
        input_bytes.len() as u64,
        &sha256,
        &config.file_name,
        w,
        h,
    );

    let row_bytes = (w as usize) * 3;
    let payload_per_frame = (w as usize) * ((h as usize) - 1) * 3;
    let frame_bytes = (w as usize) * (h as usize) * 3;
    let total_frames = ((input_bytes.len() + payload_per_frame - 1) / payload_per_frame).max(1);

    let mut child = Command::new("ffmpeg")
        .args([
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            &format!("{w}x{h}"),
            "-r",
            &fps.to_string(),
            "-i",
            "pipe:0",
            "-c:v",
            "libx264rgb",
            "-crf",
            &config.crf.to_string(),
            "-preset",
            "ultrafast",
        ])
        .arg(output_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| CodecError::EncodeFailed(format!("failed to spawn ffmpeg: {e}")))?;

    {
        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| CodecError::EncodeFailed("unable to open ffmpeg stdin".into()))?;
        let mut frame_buf = vec![0u8; frame_bytes];
        for frame_idx in 0..total_frames {
            frame_buf.fill(0);
            if frame_idx == 0 {
                frame_buf[..HEADER_LEN].copy_from_slice(&header);
            }
            let start = frame_idx * payload_per_frame;
            if start < input_bytes.len() {
                let end = (start + payload_per_frame).min(input_bytes.len());
                let slice = &input_bytes[start..end];
                frame_buf[row_bytes..row_bytes + slice.len()].copy_from_slice(slice);
            }
            stdin
                .write_all(&frame_buf)
                .map_err(|e| CodecError::EncodeFailed(format!("ffmpeg stdin write error: {e}")))?;
        }
    }

    let output = child
        .wait_with_output()
        .map_err(|e| CodecError::EncodeFailed(format!("ffmpeg wait error: {e}")))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(CodecError::EncodeFailed(format!(
            "ffmpeg exited with {}: {}",
            output.status, stderr
        )));
    }

    Ok(sha256)
}

fn probe_video_dimensions(video_path: &Path) -> Result<(u32, u32), CodecError> {
    let out = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=p=0:s=x",
        ])
        .arg(video_path)
        .output()
        .map_err(|e| CodecError::DecodeFailed(format!("failed to spawn ffprobe: {e}")))?;

    if !out.status.success() {
        return Err(CodecError::InvalidFile(format!(
            "ffprobe failed: {}",
            String::from_utf8_lossy(&out.stderr)
        )));
    }

    let text = String::from_utf8_lossy(&out.stdout);
    let trimmed = text.trim();
    let mut parts = trimmed.split('x');
    let w = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .ok_or_else(|| CodecError::InvalidFile(format!("invalid ffprobe output: {trimmed}")))?;
    let h = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .ok_or_else(|| CodecError::InvalidFile(format!("invalid ffprobe output: {trimmed}")))?;
    Ok((w, h))
}

/// Decodes a lossless GirGit MP4 back into the original file, verifying VENC header & SHA-256.
fn decode_mp4_to_file(
    video_path: &Path,
    output_path: &Path,
) -> Result<(String, u64, [u8; 32]), CodecError> {
    let (w, h) = probe_video_dimensions(video_path)?;
    let row_bytes = (w as usize) * 3;
    let payload_per_frame = (w as usize) * ((h as usize) - 1) * 3;
    let frame_bytes = (w as usize) * (h as usize) * 3;

    let mut child = Command::new("ffmpeg")
        .args(["-v", "error", "-i"])
        .arg(video_path)
        .args(["-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| CodecError::DecodeFailed(format!("failed to spawn ffmpeg: {e}")))?;

    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| CodecError::DecodeFailed("unable to read ffmpeg stdout".into()))?;

    let mut first_frame = vec![0u8; frame_bytes];
    stdout
        .read_exact(&mut first_frame)
        .map_err(|_| CodecError::InvalidFile("video contains no readable frames".into()))?;

    let parsed = parse_venc_header(&first_frame[..HEADER_LEN])?;
    if parsed.frame_w != w || parsed.frame_h != h {
        return Err(CodecError::InvalidFile(format!(
            "dimension mismatch: header says {}x{}, video is {}x{}",
            parsed.frame_w, parsed.frame_h, w, h
        )));
    }

    let expected_size = parsed.file_size as usize;
    let mut recovered = Vec::with_capacity(expected_size);

    let first_take = expected_size.min(payload_per_frame);
    recovered.extend_from_slice(&first_frame[row_bytes..row_bytes + first_take]);

    let mut frame_buf = vec![0u8; frame_bytes];
    while recovered.len() < expected_size {
        if stdout.read_exact(&mut frame_buf).is_err() {
            return Err(CodecError::InvalidFile(format!(
                "truncated video: expected {} bytes, got {}",
                expected_size,
                recovered.len()
            )));
        }
        let remaining = expected_size - recovered.len();
        let take = remaining.min(payload_per_frame);
        recovered.extend_from_slice(&frame_buf[row_bytes..row_bytes + take]);
    }

    let status = child
        .wait()
        .map_err(|e| CodecError::DecodeFailed(format!("ffmpeg wait error: {e}")))?;
    if !status.success() {
        return Err(CodecError::DecodeFailed(format!(
            "ffmpeg decode exited with {status}"
        )));
    }

    let actual_hash = compute_sha256_bytes(&recovered);
    if actual_hash != parsed.sha256 {
        return Err(CodecError::InvalidFile(
            "SHA-256 mismatch: video data was altered or re-encoded".into(),
        ));
    }

    fs::write(output_path, &recovered)
        .map_err(|e| CodecError::DecodeFailed(format!("failed to write decoded file: {e}")))?;

    let out_name = if parsed.file_name.is_empty() {
        "decoded.bin".to_string()
    } else {
        parsed.file_name
    };

    Ok((out_name, parsed.file_size, actual_hash))
}

fn persist_job_meta(job_dir: &Path, job: &Job) {
    if let Ok(bytes) = serde_json::to_vec_pretty(job) {
        let _ = fs::write(job_dir.join("meta.json"), bytes);
    }
}

async fn health_handler() -> impl IntoResponse {
    (StatusCode::OK, Json(HealthCheckResponse { ok: true }))
}

async fn encode_job_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    let mut config = EncodeConfig::default();
    let mut uploaded_bytes: Option<Vec<u8>> = None;
    let mut original_name = "upload.bin".to_string();

    while let Ok(Some(part)) = multipart.next_field().await {
        let field_name = part.name().unwrap_or("").to_string();
        match field_name.as_str() {
            "config" => {
                let text = match part.text().await {
                    Ok(t) => t,
                    Err(e) => return api_error(StatusCode::BAD_REQUEST, "INVALID_CONFIG", e.to_string()),
                };
                if !text.trim().is_empty() {
                    config = match serde_json::from_str::<EncodeConfig>(&text) {
                        Ok(c) => c,
                        Err(e) => {
                            return api_error(
                                StatusCode::BAD_REQUEST,
                                "INVALID_CONFIG",
                                format!("invalid config JSON: {e}"),
                            )
                        }
                    };
                }
            }
            "file" => {
                if let Some(fname) = part.file_name() {
                    if !fname.is_empty() {
                        original_name = fname.to_string();
                    }
                }
                let bytes = match part.bytes().await {
                    Ok(b) => b,
                    Err(e) => return api_error(StatusCode::BAD_REQUEST, "INVALID_FILE", e.to_string()),
                };
                uploaded_bytes = Some(bytes.to_vec());
            }
            _ => {}
        }
    }

    let bytes = match uploaded_bytes {
        Some(b) => b,
        None => return api_error(StatusCode::BAD_REQUEST, "INVALID_FILE", "missing 'file' part"),
    };

    let limit_bytes = max_upload_mb() * 1024 * 1024;
    if (bytes.len() as u64) > limit_bytes {
        return api_error(
            StatusCode::PAYLOAD_TOO_LARGE,
            "PAYLOAD_TOO_LARGE",
            format!("file exceeds {} MB limit", max_upload_mb()),
        );
    }

    if config.file_name == [0u8; 64] {
        let name_bytes = original_name.as_bytes();
        let len = name_bytes.len().min(64);
        config.file_name[..len].copy_from_slice(&name_bytes[..len]);
    }

    let job_id = Uuid::new_v4().to_string();
    let job_dir = jobs_root().join(&job_id);
    if let Err(e) = fs::create_dir_all(&job_dir) {
        return api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "ENCODE_FAILED",
            format!("unable to create job dir: {e}"),
        );
    }

    let input_path = job_dir.join("input.bin");
    if let Err(e) = fs::write(&input_path, &bytes) {
        return api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "ENCODE_FAILED",
            format!("unable to save upload: {e}"),
        );
    }

    let output_path = job_dir.join("output.mp4");
    let now = Utc::now().to_rfc3339();
    let job = Job {
        id: job_id.clone(),
        kind: JobKind::Encode,
        status: JobStatus::Pending,
        file_name: format!("{original_name}.mp4"),
        file_size: bytes.len() as u64,
        progress: 10,
        error: None,
        sha256: None,
        config: config.clone(),
        output_path: output_path.clone(),
        created_at: now.clone(),
        updated_at: now,
    };

    state.jobs.write().await.insert(job_id.clone(), job.clone());
    persist_job_meta(&job_dir, &job);

    let state_clone = state.clone();
    tokio::spawn(async move {
        let _permit = state_clone.semaphore.acquire().await.ok();
        {
            let mut guard = state_clone.jobs.write().await;
            if let Some(j) = guard.get_mut(&job_id) {
                j.status = JobStatus::Processing;
                j.progress = 45;
                j.updated_at = Utc::now().to_rfc3339();
                persist_job_meta(&job_dir, j);
            }
        }

        let res = tokio::task::spawn_blocking(move || {
            encode_file_to_mp4(&input_path, &output_path, &config)
        })
        .await;

        let mut guard = state_clone.jobs.write().await;
        if let Some(j) = guard.get_mut(&job_id) {
            match res {
                Ok(Ok(sha)) => {
                    j.status = JobStatus::Completed;
                    j.progress = 100;
                    j.sha256 = Some(hex_encode(&sha));
                    if let Ok(meta) = fs::metadata(&j.output_path) {
                        j.file_size = meta.len();
                    }
                }
                Ok(Err(e)) => {
                    j.status = JobStatus::Failed;
                    j.error = Some(e.to_string());
                }
                Err(e) => {
                    j.status = JobStatus::Failed;
                    j.error = Some(format!("worker panicked: {e}"));
                }
            }
            j.updated_at = Utc::now().to_rfc3339();
            persist_job_meta(&job_dir, j);
        }
    });

    (StatusCode::ACCEPTED, Json(json!({ "job": job }))).into_response()
}

async fn decode_job_handler(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    let mut uploaded_bytes: Option<Vec<u8>> = None;
    let mut original_name = "video.mp4".to_string();

    while let Ok(Some(part)) = multipart.next_field().await {
        let field_name = part.name().unwrap_or("").to_string();
        if field_name == "video" || field_name == "file" {
            if let Some(fname) = part.file_name() {
                if !fname.is_empty() {
                    original_name = fname.to_string();
                }
            }
            let bytes = match part.bytes().await {
                Ok(b) => b,
                Err(e) => return api_error(StatusCode::BAD_REQUEST, "INVALID_FILE", e.to_string()),
            };
            uploaded_bytes = Some(bytes.to_vec());
        }
    }

    let bytes = match uploaded_bytes {
        Some(b) => b,
        None => return api_error(StatusCode::BAD_REQUEST, "INVALID_FILE", "missing 'video' part"),
    };

    let limit_bytes = max_upload_mb() * 1024 * 1024;
    if (bytes.len() as u64) > limit_bytes {
        return api_error(
            StatusCode::PAYLOAD_TOO_LARGE,
            "PAYLOAD_TOO_LARGE",
            format!("video exceeds {} MB limit", max_upload_mb()),
        );
    }

    let job_id = Uuid::new_v4().to_string();
    let job_dir = jobs_root().join(&job_id);
    if let Err(e) = fs::create_dir_all(&job_dir) {
        return api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DECODE_FAILED",
            format!("unable to create job dir: {e}"),
        );
    }

    let input_path = job_dir.join("input.mp4");
    if let Err(e) = fs::write(&input_path, &bytes) {
        return api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DECODE_FAILED",
            format!("unable to save video: {e}"),
        );
    }

    let output_path = job_dir.join("decoded.bin");
    let now = Utc::now().to_rfc3339();
    let job = Job {
        id: job_id.clone(),
        kind: JobKind::Decode,
        status: JobStatus::Pending,
        file_name: original_name,
        file_size: bytes.len() as u64,
        progress: 10,
        error: None,
        sha256: None,
        config: EncodeConfig::default(),
        output_path: output_path.clone(),
        created_at: now.clone(),
        updated_at: now,
    };

    state.jobs.write().await.insert(job_id.clone(), job.clone());
    persist_job_meta(&job_dir, &job);

    let state_clone = state.clone();
    tokio::spawn(async move {
        let _permit = state_clone.semaphore.acquire().await.ok();
        {
            let mut guard = state_clone.jobs.write().await;
            if let Some(j) = guard.get_mut(&job_id) {
                j.status = JobStatus::Processing;
                j.progress = 45;
                j.updated_at = Utc::now().to_rfc3339();
                persist_job_meta(&job_dir, j);
            }
        }

        let res = tokio::task::spawn_blocking(move || decode_mp4_to_file(&input_path, &output_path)).await;

        let mut guard = state_clone.jobs.write().await;
        if let Some(j) = guard.get_mut(&job_id) {
            match res {
                Ok(Ok((recovered_name, size, sha))) => {
                    j.status = JobStatus::Completed;
                    j.progress = 100;
                    j.file_name = recovered_name;
                    j.file_size = size;
                    j.sha256 = Some(hex_encode(&sha));
                }
                Ok(Err(e)) => {
                    j.status = JobStatus::Failed;
                    j.error = Some(e.to_string());
                }
                Err(e) => {
                    j.status = JobStatus::Failed;
                    j.error = Some(format!("worker panicked: {e}"));
                }
            }
            j.updated_at = Utc::now().to_rfc3339();
            persist_job_meta(&job_dir, j);
        }
    });

    (StatusCode::ACCEPTED, Json(json!({ "job": job }))).into_response()
}

async fn get_job_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<String>,
) -> Response {
    let guard = state.jobs.read().await;
    match guard.get(&id) {
        Some(job) => (StatusCode::OK, Json(json!({ "job": job }))).into_response(),
        None => api_error(StatusCode::NOT_FOUND, "JOB_NOT_FOUND", format!("job {id} not found")),
    }
}

async fn download_job_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<String>,
) -> Response {
    let job = {
        let guard = state.jobs.read().await;
        guard.get(&id).cloned()
    };

    let job = match job {
        Some(j) => j,
        None => return api_error(StatusCode::NOT_FOUND, "JOB_NOT_FOUND", format!("job {id} not found")),
    };

    if job.status != JobStatus::Completed {
        return api_error(
            StatusCode::BAD_REQUEST,
            "JOB_NOT_READY",
            "job has not completed yet",
        );
    }

    let bytes = match fs::read(&job.output_path) {
        Ok(b) => b,
        Err(e) => {
            return api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DOWNLOAD_FAILED",
                format!("unable to read output file: {e}"),
            )
        }
    };

    let content_type = match job.kind {
        JobKind::Encode => "video/mp4",
        JobKind::Decode => "application/octet-stream",
    };

    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    if let Ok(disp) = HeaderValue::from_str(&format!("attachment; filename=\"{}\"", job.file_name)) {
        headers.insert(header::CONTENT_DISPOSITION, disp);
    }

    (StatusCode::OK, headers, Body::from(bytes)).into_response()
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .or_else(|_| std::env::var("RUST_SERVER_PORT"))
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3001);

    let host: [u8; 4] = if std::env::var("PORT").is_ok() {
        [0, 0, 0, 0]
    } else {
        [127, 0, 0, 1]
    };

    let addr = std::net::SocketAddr::from((host, port));
    let listener = tokio::net::TcpListener::bind(&addr).await.unwrap();
    println!("GirGit server listening on http://{addr}");

    let state = AppState {
        jobs: Arc::new(RwLock::new(HashMap::new())),
        semaphore: Arc::new(Semaphore::new(MAX_CONCURRENT_JOBS)),
    };

    let body_limit = (max_upload_mb() as usize) * 1024 * 1024;
    let app = Router::new()
        .route("/api/health", get(health_handler))
        .route("/api/encode", post(encode_job_handler))
        .route("/api/decode", post(decode_job_handler))
        .route("/api/jobs/:id", get(get_job_handler))
        .route("/api/jobs/:id/download", get(download_job_handler))
        .layer(DefaultBodyLimit::max(body_limit))
        .with_state(state);

    axum::serve(listener, app).await.unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_venc_header_roundtrip() {
        let payload = b"girgit test payload";
        let sha = compute_sha256_bytes(payload);
        let mut fname = [0u8; 64];
        fname[..8].copy_from_slice(b"test.txt");
        let hdr = build_venc_header(payload.len() as u64, &sha, &fname, 1280, 720);
        let parsed = parse_venc_header(&hdr).expect("header should parse");
        assert_eq!(parsed.file_size, payload.len() as u64);
        assert_eq!(parsed.sha256, sha);
        assert_eq!(parsed.file_name, "test.txt");
        assert_eq!(parsed.frame_w, 1280);
        assert_eq!(parsed.frame_h, 720);
    }

    #[test]
    fn test_ffmpeg_encode_decode_roundtrip() {
        let dir = std::env::temp_dir().join(format!("girgit_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let input_path = dir.join("orig.bin");
        let mp4_path = dir.join("out.mp4");
        let decoded_path = dir.join("decoded.bin");

        let data: Vec<u8> = (0..4096).map(|i| ((i * 31 + 7) % 256) as u8).collect();
        fs::write(&input_path, &data).unwrap();

        let mut cfg = EncodeConfig::default();
        cfg.frame_w = 128;
        cfg.frame_h = 72;
        cfg.file_name[..8].copy_from_slice(b"orig.bin");

        let enc_sha = encode_file_to_mp4(&input_path, &mp4_path, &cfg).expect("encode ok");
        let (name, size, dec_sha) = decode_mp4_to_file(&mp4_path, &decoded_path).expect("decode ok");
        assert_eq!(name, "orig.bin");
        assert_eq!(size, data.len() as u64);
        assert_eq!(enc_sha, dec_sha);
        assert_eq!(fs::read(&decoded_path).unwrap(), data);

        let _ = fs::remove_dir_all(&dir);
    }
}
