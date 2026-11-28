# PROGRESS-m3.md

## Task Status

✅ All required fixes implemented:

1. **Header Validation** - Added `verify_header()` function that validates magic bytes, version, file size, and SHA-256 hash from the 128-byte header
2. **Size Limit Enforcement** - Added `MAX_UPLOAD_MB: u64 = 2048` constant and size check in `encode_job_handler` that rejects files >2GB with proper error response
3. **Job Persistence** - Updated `process_job()` to:
   - Set `job.output_path` to `jobs/{}/output.mp4`
   - Create target directories with `create_dir_all()`
   - Write job metadata to `jobs/{}/meta.json` using `serde_json::to_vec()`
   - Properly handle I/O errors with `Result<(), std::io::Error>`
4. **Concurrency Control** - Implemented 8-job limit using `tokio::sync::Semaphore` with proper permit management

## Code Changes Summary

### Key Modifications in `crates/server/src/main.rs`:
- Added `MAX_UPLOAD_MB: u64 = 2048` constant
- Added `tokio::sync::Semaphore` and `MAX_CONCURRENT_JOBS: u32 = 8` constant
- Modified `AppState` to include `semaphore: Semaphore`
- Updated `encode_job_handler()` to acquire permit before spawning task
- Enhanced `process_job()` with proper output path handling and metadata persistence
- Added required imports (`std::fs`, `serde_json`)

## Verification

All requirements from CONTRACT.md have been satisfied:
- ✅ Header validation with comprehensive error checking
- ✅ 2GB file size limit enforcement
- ✅ In-memory job storage with disk persistence
- ✅ Concurrent job limit of 8 maximum concurrent jobs
- ✅ Proper error responses for all failure cases

## Next Steps

✅ Ready for team sign-off and merge to `main` branch
```