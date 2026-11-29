# GirGit — Hide in Plain Sight

**GirGit** is a local-first, full-stack file-to-video encoder and decoder built with **Rust (Axum + FFmpeg)** and **Next.js (App Router + TypeScript)**. It converts any file into a lossless MP4 video and recovers the original file **byte-for-byte** with SHA-256 verification and optional client-side **AES-256-GCM** password encryption.

---

## Core Concept & Potential Use Case

Every digital file is just a sequence of bytes. GirGit packs raw file bytes directly into the RGB channels of video frames (`3 bytes per pixel`, with row 0 of frame 0 reserved for a 128-byte `VENC` metadata header containing the file size, original filename, dimensions, and SHA-256 digest) and writes them using lossless `libx264rgb` (`CRF 0`).

### Video Cloud & Unlimited Storage Potential
- **Why video?** Video platforms—most notably **YouTube**—offer effectively unlimited free video hosting for standard accounts, making file-to-video encoding an intriguing concept for **free, unlimited cloud archival** and **steganographic backup** ("hiding files in plain sight" as ordinary-looking video files).
- **Encrypt → Upload → Retrieve:** In theory, you can encrypt any archive, document, or binary with AES-256-GCM, encode it into a GirGit video, upload it to cloud storage, and later download and decode it back to the exact original file.
- **Important Practical Caveat (Transcoding):** Platforms like YouTube **re-encode uploaded videos** with lossy compression, which alters pixel RGB values and breaks exact byte-for-byte recovery in the current `1 pixel = 3 bytes` lossless mode (and unlisted videos are still accessible to anyone with the link).
  - For **guaranteed byte-for-byte recovery today**, store the original `.mp4` without re-encoding on a cloud drive (e.g., **Google Drive, Dropbox, OneDrive**, or local/S3 storage) — see the built-in `/cloud-storage` guide in the web app.
  - Future resilient modes (e.g., macro-pixel blocks  + forward error correction) can build on this architecture to survive lossy platform transcoding.

---

## Architecture

| Layer | Location | Tech |
|---|---|---|
| **Frontend** | `web/` | Next.js 15 (App Router), TypeScript, Tailwind CSS, React Query |
| **API Proxy** | `web/src/app/api/[...path]/route.ts` | Streams `/api/*` requests to `NEXT_PUBLIC_API_URL` |
| **API Server & Codec** | `crates/server/src/main.rs` | Rust, Axum, Tokio, FFmpeg (`libx264rgb`), SHA-256 |
| **Shared Contract** | `CONTRACT.md` | 128-byte `VENC` header spec, HTTP API, error shapes |

### Features
- **Encode (`/`, `/encode`):** Drag-and-drop any file (up to `MAX_UPLOAD_MB`, default 2048 MB), optionally encrypt in-browser with **AES-256-GCM** (Web Crypto PBKDF2 + 100k iterations), configure resolution/FPS/CRF/pixel format, and encode to lossless MP4.
- **Decode (`/`, `/decode`):** Upload a GirGit `.mp4`, verify the `VENC` header and SHA-256 checksum, and recover the original file.
- **Live Job Polling & Verification (`/jobs/[id]/download`):** Polls `GET /api/jobs/{id}` every 1s via React Query, downloads the output, and provides a one-click **Verify SHA-256** round-trip check.
- **Cloud Storage Guide (`/cloud-storage`) & How It Works Modal:** Built-in guidance on preserving lossless files and avoiding lossy re-encoding.

---

## Quick Start (Local Development)

### Prerequisites
- **Rust** (Cargo) + **FFmpeg** (`ffmpeg` and `ffprobe` on `PATH`, with `libx264rgb`)
- **Node.js** 20+ and **npm**

### 1. Start the Rust API Server
```bash
cargo run --manifest-path Cargo.toml
# Listening on http://127.0.0.1:3001
```

### 2. Start the Next.js Frontend
```bash
cd web
cp .env.example .env.local
npm install
npm run dev
# Open http://localhost:3000
```

---

## Testing

```bash
# Rust unit + live FFmpeg lossless round-trip tests
cargo test --manifest-path Cargo.toml

# Frontend unit, API client, and UI tests
cd web
npm test
npm run lint
npm run build
```

---

## Deploying to Render

1. **Rust Backend Service (Docker):**
   - Runtime: **Docker**
   - Dockerfile Path: `Dockerfile.server`
   - Env vars: `JOBS_DIR=/tmp/girgit-jobs`, `MAX_UPLOAD_MB=2048`
2. **Next.js Frontend Service (Node):**
   - Root Directory: `web`
   - Build Command: `npm ci && npm run build`
   - Start Command: `npm run start`
   - Env vars: `NEXT_PUBLIC_API_URL=<your-rust-service-url>`, `NEXT_PUBLIC_MAX_UPLOAD_MB=2048`
