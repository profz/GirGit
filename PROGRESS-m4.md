# PROGRESS-m4.md

## Task Status

Implemented the Next.js (App Router, TypeScript) frontend under `web/` for GirGit, matching the Figma Make reference designs (`references/`) and the `CONTRACT.md` / `antigravity_prompt.md` specifications.

### Implemented Files (`web/`)
- `web/src/app/types.ts` — Shared `CONTRACT.md` constants (`MAGIC`, `FORMAT_VERSION`, `DEFAULT_WIDTH`, `DEFAULT_HEIGHT`, `HEADER_LEN`, `MAX_UPLOAD_MB`), `EncodeConfig`, `Job`, `ApiErrorShape`, `normalizeJob()`.
- `web/src/app/api/[...path]/route.ts` — Next.js App Router proxy forwarding `/api/*` requests (including `multipart/form-data` streams) to `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`) without client-side CORS hardcoding.
- `web/src/lib/crypto.ts` — Client-side Web Crypto SHA-256 hashing (`computeSha256Hex`) and optional AES-256-GCM encryption/decryption (`encryptFileAesGcm`, `decryptBytesAesGcm`).
- `web/src/lib/api.ts` — Typed API client for `/api/health`, `/api/encode`, `/api/decode`, `/api/jobs/{id}`, `/api/jobs/{id}/download`, with `EncodeConfig.file_name` serialized as a 64-byte zero-padded UTF-8 array.
- `web/src/hooks/useJobPolling.ts` — React Query hooks (`useHealthCheck`, `useJobPolling`) with 1s polling that stops automatically on `completed` or `failed`.
- `web/src/components/` — `Navbar`, `Footer`, `ChameleonLogo`, `HeroIllustration`, `HowItWorksModal`, `ConverterCard`, `QueryProvider`.
- `web/src/app/page.tsx` — Main GirGit converter landing page (`Hide in plain sight.`).
- `web/src/app/encode/page.tsx` — Dedicated `/encode` page with expanded `EncodeConfig` settings.
- `web/src/app/decode/page.tsx` — Dedicated `/decode` page.
- `web/src/app/cloud-storage/page.tsx` — `Free cloud storage?` guide page.
- `web/src/app/jobs/[id]/download/page.tsx` — Job status, download, and SHA-256 round-trip verification page.
- `web/src/test/` — Vitest + React Testing Library unit and integration tests.

## Cross-Area Requests (per CONTRACT.md §3)

> **Request to @M3:** `crates/server/src/main.rs` currently fails `cargo check` (unclosed brace at line 216/248, missing imports such as `Uuid`, `Json`, `AsyncWriteExt`, `Arc<RwLock<HashMap>>`), and is missing `/api/decode`, `/api/jobs/{id}`, and `/api/jobs/{id}/download` routes in `Router::new()`. Please wire these endpoints to `encoder` and `decoder` so full Rust ↔ Next.js end-to-end encoding/decoding works live.

> **Request to @M5:** Root `Cargo.toml` only lists `members = ["crates/server"]`, which causes `cargo test --manifest-path crates/encoder/Cargo.toml` to fail with a workspace membership error. Consider adding `core`, `crates/encoder`, and `crates/decoder` to `[workspace].members`.
