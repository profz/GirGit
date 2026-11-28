export const MAGIC: readonly [number, number, number, number] = [0x56, 0x45, 0x4e, 0x43];
export const FORMAT_VERSION = 1;
export const DEFAULT_WIDTH = 1280;
export const DEFAULT_HEIGHT = 720;
export const DEFAULT_CRF = 0;
export const DEFAULT_FPS = 30;
export const DEFAULT_PIX_FMT = 'rgb24';
export const HEADER_LEN = 128;

export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 2048);
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export interface EncodeConfig {
  frame_w: number; // default 1280
  frame_h: number; // default 720
  crf: number; // ffmpeg crf, default 0 (lossless)
  fps: number; // default 30
  pix_fmt: string; // default "rgb24" or "yuv444p"
  file_name: string; // UTF-8, zero-padded to 64 bytes on backend
}

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type JobKind = 'encode' | 'decode';

export interface Job {
  id: string;
  status: JobStatus;
  kind?: JobKind;
  created_at: string; // ISO timestamp
  updated_at?: string;
  file_name: string;
  file_size: number;
  progress?: number; // 0..100
  error?: string;
  sha256?: string;
  config?: Partial<EncodeConfig>;
}

export interface ApiErrorShape {
  error: string;
  message: string;
  status: number;
}

export interface HealthResponse {
  ok: boolean;
}

export function createDefaultEncodeConfig(fileName = ''): EncodeConfig {
  return {
    frame_w: DEFAULT_WIDTH,
    frame_h: DEFAULT_HEIGHT,
    crf: DEFAULT_CRF,
    fps: DEFAULT_FPS,
    pix_fmt: DEFAULT_PIX_FMT,
    file_name: fileName.slice(0, 64),
  };
}

/**
 * Normalizes job payloads from the Rust server (handles PascalCase enum variants
 * like `Pending`/`Completed` as well as lowercase `pending`/`completed`, and
 * `{ job_id }` or `{ job }` shapes).
 */
export function normalizeJob(raw: unknown): Job {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const inner =
    typeof obj.job === 'object' && obj.job !== null
      ? (obj.job as Record<string, unknown>)
      : obj;

  const rawStatus = String(inner.status ?? 'pending').toLowerCase();
  const status: JobStatus =
    rawStatus === 'processing' || rawStatus === 'completed' || rawStatus === 'failed'
      ? rawStatus
      : 'pending';

  return {
    id: String(inner.id ?? inner.job_id ?? obj.job_id ?? ''),
    status,
    kind:
      inner.kind === 'decode' || inner.kind === 'encode'
        ? inner.kind
        : undefined,
    created_at: String(inner.created_at ?? new Date().toISOString()),
    updated_at: inner.updated_at ? String(inner.updated_at) : undefined,
    file_name: String(inner.file_name ?? 'output.bin'),
    file_size: Number(inner.file_size ?? 0),
    progress: typeof inner.progress === 'number' ? inner.progress : undefined,
    error: inner.error ? String(inner.error) : undefined,
    sha256: inner.sha256 ? String(inner.sha256) : undefined,
    config:
      typeof inner.config === 'object' && inner.config !== null
        ? (inner.config as Partial<EncodeConfig>)
        : undefined,
  };
}

export function isTerminalStatus(status: JobStatus): boolean {
  return status === 'completed' || status === 'failed';
}
