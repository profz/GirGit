# Prompt for Antigravity AI – Frontend (Next.js) Implementation (M4 Task)

## Overview
Create the **Next.js (App Router) frontend** for the Video‑Encode stack. The frontend must:

1. **Communicate** with the Rust API server (default `http://localhost:3001` via `NEXT_PUBLIC_API_URL`).
2. **Implement** all API endpoints defined in CONTRACT.md (§5) – health check, encode, decode, job status, download.
3. **Use** the shared data model from `crates/core` (Job structure, EncodeConfig, etc.) – types can be generated or copied into `src/app/types.ts`.
4. **Provide** a seamless user experience: upload a video file, configure encode settings, see job progress, and download the encoded video.
5. **Ensure** round‑trip correctness: after encoding → decoding, the output file must be byte‑for‑byte identical to the original (SHA‑256 match).

## Scope (M4 Responsibilities)
- All files under `web/` (or `src/app`) – pages, components, hooks, utilities, styles.
- No changes to backend (`crates/server`), encoder/decoder, or core types – only request changes via M5 if needed.
- Follow the **Workflow Rules** (§8) – work only on branch `feat/m4-web`, never commit to `main`, keep commits small, run tests before each commit.

## Detailed Requirements

### 1. Environment & Setup
- Read `.env.example` and ensure `NEXT_PUBLIC_API_URL` is available (default `http://localhost:3001`).
- Install dependencies: `npm ci` (or `yarn`) after cloning the repo.
- Run `npm run dev` to start the dev server; it should proxy API calls to the Rust server (via Next.js middleware or built‑in API route).

### 2. Core Types (`src/app/types.ts`)
```ts
export const MAGIC: readonly [number, number, number, number] = [0x56,0x45,0x4E,0x43];
export const FORMAT_VERSION: number = 1;
export const DEFAULT_WIDTH: number = 1280;
export const DEFAULT_HEIGHT: number = 720;
export const HEADER_LEN: number = 128;

export interface EncodeConfig {
  frame_w: number;          // default 1280
  frame_h: number;         // default 720
  crf: number;             // ffmpeg crf, default 0 (lossless)
  fps: number;             // default 30
  pix_fmt: string;         // default "rgb24" or "yuv444p"
  file_name: string;       // UTF‑8, zero‑padded to 64 bytes
}

export interface Job {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: string;      // ISO timestamp
  file_name: string;
  file_size: number;
  // other fields as needed for status polling
}
```

### 3. API Integration (`src/app/api/...`)
- **Health Check**: `GET /api/health` → display “OK” status.
- **Upload / Encode**: 
  - Page: `/encode`
  - Form: file input (`<input type="file" accept="video/*">`) + optional config UI (width, height, crf, fps, pixel format).
  - On submit: `POST /api/encode` with `multipart/form-data` (`file`, `config?`).
  - Show job ID, poll status via `GET /api/jobs/{id}` every 1 s (React Query/SWR).
- **Decode**:
  - Page: `/decode`
  - Form: video file input.
  - On submit: `POST /api/decode` → job ID, same polling logic.
- **Job Status**: `GET /api/jobs/{id}` → display status, progress bar if applicable.
- **Download**:
  - Page: `/jobs/[id]/download`
  - Button triggers `GET /api/jobs/{id}/download` and streams the video file to the user.

### 4. UI/UX
- Use **React Query** (or SWR) for data fetching & caching.
- Show loading spinners, error banners (using the error shape from CONTRACT.md), and success notifications.
- Validate user input (file size ≤ `MAX_UPLOAD_MB` from `.env.example`), show appropriate messages.
- Responsive design – works on mobile and desktop.

### 5. Round‑Trip Verification (Testing)
- After a successful encode → decode cycle, download the resulting file.
- Compute SHA‑256 of the original file (client‑side) and compare with the decoded file (client‑side). Alert user if they differ.
- Provide a “Verify” button on the job status page that triggers this check and reports the result.

### 6. Build & Run
- `npm install`
- `npm run dev` – verify the dev server starts without errors.
- Run `npm test` (or `yarn test`) – ensure all tests pass.
- No linting or formatting errors (`next lint`, `prettier`).

### 7. Acceptance Criteria (Definition of Done)
- [ ] All pages listed above are implemented and functional.
- [ ] API calls conform exactly to the contract (status codes, request/response shapes).
- [ ] UI reflects loading, error, and success states as specified.
- [ ] Round‑trip encode/decode test passes (SHA‑256 match).
- [ ] Tests pass (`npm test`), no type or lint errors.
- [ ] Progress file `PROGRESS-m4.md` is updated with a brief status summary.
- [ ] No edits outside the `src/app` / `web` directory; all changes are confined to M4’s ownership.

### 8. Deliverables
- A set of Next.js files under `src/app/` (pages, components, hooks, types, utils) that satisfy the above requirements.
- Updated `PROGRESS-m4.md` reflecting completion.
- No breaking changes to existing backend or core crates.

---  
*When you finish, update your branch (`feat/m4-web`), commit, and open a PR. M5 will review and merge.*