import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultEncodeConfig,
  FORMAT_VERSION,
  HEADER_LEN,
  MAGIC,
  normalizeJob,
} from '@/app/types';
import {
  ApiClientError,
  fetchHealth,
  fetchJobStatus,
  serializeEncodeConfig,
  submitDecodeJob,
  submitEncodeJob,
} from '@/lib/api';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CONTRACT.md types & API client', () => {
  it('matches CONTRACT.md header constants', () => {
    expect(MAGIC).toEqual([0x56, 0x45, 0x4e, 0x43]);
    expect(FORMAT_VERSION).toBe(1);
    expect(HEADER_LEN).toBe(128);
  });

  it('serializes EncodeConfig file_name as 64-byte zero-padded array', () => {
    const cfg = createDefaultEncodeConfig('demo.txt');
    const serialized = serializeEncodeConfig(cfg);
    const arr = serialized.file_name as number[];
    expect(arr).toHaveLength(64);
    expect(arr.slice(0, 8)).toEqual(Array.from(new TextEncoder().encode('demo.txt')));
    expect(arr.slice(8).every((b) => b === 0)).toBe(true);
  });

  it('normalizes both { job } and { job_id } and PascalCase statuses', () => {
    const j1 = normalizeJob({ job_id: 'abc-123' });
    expect(j1.id).toBe('abc-123');
    expect(j1.status).toBe('pending');

    const j2 = normalizeJob({
      job: {
        id: 'xyz-789',
        status: 'Completed',
        file_name: 'out.mp4',
        file_size: 4096,
        created_at: '2026-11-29T00:00:00Z',
      },
    });
    expect(j2.id).toBe('xyz-789');
    expect(j2.status).toBe('completed');
    expect(j2.file_size).toBe(4096);
  });

  it('calls /api/health, /api/encode, /api/decode, and /api/jobs/{id}', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ job: { id: 'job-1', status: 'pending' } }), { status: 202 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ job: { id: 'job-2', status: 'processing' } }), {
          status: 202,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ job: { id: 'job-1', status: 'completed' } }), {
          status: 200,
        }),
      );

    vi.stubGlobal('fetch', fetchMock);

    const health = await fetchHealth();
    expect(health.ok).toBe(true);

    const encJob = await submitEncodeJob(
      new File(['abc'], 'abc.txt'),
      createDefaultEncodeConfig('abc.txt'),
    );
    expect(encJob.id).toBe('job-1');

    const decJob = await submitDecodeJob(new File(['mp4'], 'abc.mp4', { type: 'video/mp4' }));
    expect(decJob.id).toBe('job-2');

    const polled = await fetchJobStatus('job-1');
    expect(polled.status).toBe('completed');
  });

  it('throws ApiClientError with CONTRACT.md error shape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'INVALID_FILE',
            message: 'magic bytes not VENC',
            status: 400,
          }),
          { status: 400 },
        ),
      ),
    );

    await expect(fetchJobStatus('bad-id')).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'INVALID_FILE',
      message: 'magic bytes not VENC',
      status: 400,
    } satisfies Partial<ApiClientError>);
  });
});
