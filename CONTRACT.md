# CONTRACT.md — Video-Encode (Rust + Next.js)

**Status:** Draft — review with the full team, then commit before anyone writes code.
**Rule:** Nobody edits this file without team agreement. It is the single source of truth.
**Scope:** Backend (Rust workspace) + Frontend (Next.js). No DB service; jobs live in memory / on disk.

---

## 1. Stack

| Layer      | Tech                                        |
|------------|---------------------------------------------|
| Encoder    | Rust crate `encoder` (PNG frames → mp4 via ffmpeg CLI) |
| Decoder    | Rust crate `decoder` (mp4 frames → bytes)     |
| API server | Rust crate `server` (axum, tokio, multipart)  |
| Frontend   | Next.js (App Router, TypeScript)              |
| Shared     | `core` crate: types, header format, constants |

## 2. Team & Ownership Map

One person owns each file. Others **request a change** — never edit someone else's area.

| Member | Area (owns)                              | Branch           | Progress file    |
|--------|------------------------------------------|------------------|------------------|
| M1     | `crates/encoder/**`                      | `feat/m1-encoder`| `PROGRESS-m1.md` |
| M2     | `crates/decoder/**`                      | `feat/m2-decoder`| `PROGRESS-m2.md` |
| M3     | `crates/server/**`, `src/app/api` proxy  | `feat/m3-server` | `PROGRESS-m3.md` |
| M4     | `web/**` (all Next.js), `src/app` pages  | `feat/m4-web`    | `PROGRESS-m4.md` |
| M5     | `crates/core/**`, `tests/**`, `docs/**`  | `feat/m5-core`   | `PROGRESS-m5.md` |

### Shared files — owned by M5 (requests only, per §3)

- `Cargo.toml` (workspace root), `Cargo.lock`
- `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`
- `crates/core/**` (types, header format, constants — the real contract)
- `.env.example`, `AGENTS.md`, this `CONTRACT.md`, `rustfmt.toml`, `.prettierrc`

## 3. Cross-area requests

Write requests in your PR/progress file instead of editing:

> **Request to @M5:** Add `BlockSize::Large = 4` to `core` — encoder needs it for 4x4 macro-pixel mode.

## 4. Encoding Format (the actual contract)

Both encoder and decoder MUST implement exactly this. Changes need full-team sign-off.

### 4.1 Density scheme

- Every pixel stores **3 bytes**: R, G, B channels.
- Default resolution: **1280x720** (configurable via `EncodeConfig`).
- Usable payload per frame: `(width * height - 1) * 3` bytes — **row 0 is reserved for the frame header**.
- Frames are written sequentially; data fills left→right, top→bottom.

### 4.2 Header frame (frame index 0)

Row 0 pixels encode a fixed 128-byte header, little-endian:

| Bytes | Field      | Type     | Notes                                   |
|-------|------------|----------|-----------------------------------------|
| 0–3   | magic      | `[u8;4]` | `0x56, 0x45, 0x4E, 0x43` ("VENC")        |
| 4–7   | version    | u32      | `1`                                     |
| 8–15  | file_size  | u64      | original file size in bytes             |
| 16–47 | sha256     | [u8;32]  | SHA-256 of the original file            |
| 48–111| file_name  | [u8;64]  | UTF-8, zero-padded                      |
| 112–115| block_w   | u32      | frame width  (default 1280)             |
| 116–119| block_h   | u32      | frame height (default 720)              |
| 120–127| reserved  | —        | zeros                                   |

- Decoder MUST verify magic, version, file_size, and sha256. Any mismatch → `DecodeError::InvalidFile` with a clear message.
- Final frame: unused payload bytes after EOF are zeros.

### 4.3 EncodeConfig / shared constants (crate `core`)

```rust
pub const MAGIC: [u8; 4] = *b"VENC";
pub const FORMAT_VERSION: u32 = 1;
pub const DEFAULT_WIDTH: u32 = 1280;
pub const DEFAULT_HEIGHT: u32 = 720;
pub const HEADER_LEN: usize = 128;

#[derive(Clone, Serialize, Deserialize)]
pub struct EncodeConfig {
    pub width: u32,          // default 1280
    pub height: u32,         // default 720
    pub crf: u32,            // ffmpeg crf, default 18 (visually lossless-ish)
    pub fps: u32,            // default 30, arbitrary for data
}

pub enum JobStatus { Queued, Encoding, Decoding, Done, Failed(String) }

pub struct Job {
    pub id: Uuid,
    pub kind: JobKind,          // Encode | Decode
    pub status: JobStatus,
    pub input_name: String,
    pub output_path: Option<PathBuf>,
    pub error: Option<String>,
}
```

## 5. HTTP API (M3 owns server; M4 builds frontend against these)

Base: `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`). Next.js dev proxy at `src/app/api/[...path]/route.ts` forwards to the Rust server so the frontend never hardcodes CORS.

| Method | Path                  | Request                  | Response                          | Owner |
|--------|-----------------------|--------------------------|-----------------------------------|-------|
| GET    | `/api/health`         | —                        | `{ "ok": true }`                  | M3    |
| POST   | `/api/encode`         | multipart: `file`, `config?` | `{ job }` (202)               | M3    |
| POST   | `/api/decode`         | multipart: `video`       | `{ job }` (202)                   | M3    |
| GET    | `/api/jobs/{id}`      | —                        | `{ job }`                         | M3    |
| GET    | `/api/jobs/{id}/download` | —                    | video/mp4 (encode) or octet-stream (decode) | M3 |

- Jobs are in-memory + `jobs/` working dir on disk; max 8 concurrent (tokio semaphore).
- `GET /api/jobs/{id}` polls every 1s from the frontend; terminal states stop polling.

### Error shape (all endpoints)

```json
{ "error": "ERROR_CODE", "message": "human readable", "status": 400 }
```

Codes: `INVALID_FILE`, `UNSUPPORTED_FORMAT`, `JOB_NOT_FOUND`, `DECODE_FAILED`, `ENCODE_FAILED`, `PAYLOAD_TOO_LARGE` (limit 2 GB input).

## 6. Data model

No database. `Job` (§4.3) is the only shared structure, serialized as JSON via `core`. On-disk layout owned by M3:

```
jobs/
  {id}/
    input.bin      # uploaded file
    output.mp4     # encode result
    meta.json      # serialized Job
```

## 7. Environment (.env.example)

```bash
RUST_SERVER_PORT=3001
JOBS_DIR=./jobs
MAX_UPLOAD_MB=2048
NEXT_PUBLIC_API_URL=http://localhost:3001
```

## 8. Workflow Rules (all agents must follow)

1. Work only on your branch. Never commit to `main`.
2. Edit only files in your area (§2). Shared files via request only.
3. No reformatting, no dependency changes without asking M5.
4. Run `cargo test` / `npm test` before every commit; M5 owns CI config.
5. Small commits, `git add -p` review.
6. Update your own `PROGRESS-<name>.md` only.
7. Never force-push shared branches.
8. Merge round every 1–2 hours into `main`; everyone runs `git pull --rebase origin main` after.
9. Single formatter setup (`rustfmt.toml`, `.prettierrc`) committed by M5 before coding starts.

## 9. Definition of Done (per task)

- [ ] Tests pass (`cargo test`, `npm test`)
- [ ] No files outside your area touched (`git diff --name-only main`)
- [ ] Cross-area needs written as requests, not edits
- [ ] Progress file updated
- [ ] Round-trip verified: encode → decode reproduces the original byte-for-byte (sha256 match)

---

*Sign-off (commit once all 5 agree):*

- [ ] M1 (encoder)  - [ ] M2 (decoder)  - [ ] M3 (server)  - [ ] M4 (web)  - [ ] M5 (core/tests)
