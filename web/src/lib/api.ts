import {
  ApiErrorShape,
  EncodeConfig,
  HealthResponse,
  Job,
  normalizeJob,
} from '@/app/types';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(shape: ApiErrorShape) {
    super(shape.message);
    this.name = 'ApiClientError';
    this.code = shape.error;
    this.status = shape.status;
  }
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const body = (await res.json()) as Partial<ApiErrorShape>;
    return new ApiClientError({
      error: body.error ?? 'API_ERROR',
      message: body.message ?? `Request failed with status ${res.status}`,
      status: body.status ?? res.status,
    });
  } catch {
    return new ApiClientError({
      error: 'API_ERROR',
      message: res.statusText || `Request failed with status ${res.status}`,
      status: res.status,
    });
  }
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as HealthResponse;
}

/**
 * Rust's EncodeConfig expects `file_name: [u8; 64]` (a 64-element byte array)
 * in JSON. We convert the UTF-8 string into a zero-padded 64-byte array when
 * serializing for the backend.
 */
export function serializeEncodeConfig(config: EncodeConfig): Record<string, unknown> {
  const encoded = new TextEncoder().encode(config.file_name);
  const fileNameBytes = new Array<number>(64).fill(0);
  const len = Math.min(encoded.length, 64);
  for (let i = 0; i < len; i++) {
    fileNameBytes[i] = encoded[i];
  }
  return {
    frame_w: config.frame_w,
    frame_h: config.frame_h,
    crf: config.crf,
    fps: config.fps,
    pix_fmt: config.pix_fmt,
    file_name: fileNameBytes,
  };
}

export async function submitEncodeJob(file: File, config?: EncodeConfig): Promise<Job> {
  const form = new FormData();
  form.append('file', file);
  if (config) {
    form.append('config', JSON.stringify(serializeEncodeConfig(config)));
  }

  const res = await fetch('/api/encode', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const data = await res.json();
  const job = normalizeJob(data);
  if (!job.file_name || job.file_name === 'output.bin') {
    job.file_name = file.name;
  }
  if (!job.file_size) {
    job.file_size = file.size;
  }
  job.kind = 'encode';
  return job;
}

export async function submitDecodeJob(video: File): Promise<Job> {
  const form = new FormData();
  form.append('video', video);

  const res = await fetch('/api/decode', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const data = await res.json();
  const job = normalizeJob(data);
  if (!job.file_name || job.file_name === 'output.bin') {
    job.file_name = video.name;
  }
  if (!job.file_size) {
    job.file_size = video.size;
  }
  job.kind = 'decode';
  return job;
}

export async function fetchJobStatus(jobId: string): Promise<Job> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const data = await res.json();
  return normalizeJob(data);
}

export async function downloadJobOutput(jobId: string): Promise<{
  blob: Blob;
  filename: string;
}> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/download`);
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const contentType = res.headers.get('content-type') ?? '';
  const fallbackExt = contentType.includes('video/') ? 'mp4' : 'bin';
  const filename = match?.[1] ?? `girgit-${jobId}.${fallbackExt}`;

  const blob = await res.blob();
  return { blob, filename };
}
