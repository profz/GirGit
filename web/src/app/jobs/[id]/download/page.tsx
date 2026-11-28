'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { ChangeEvent, useState } from 'react';
import { useJobPolling } from '@/hooks/useJobPolling';
import { ApiClientError, downloadJobOutput } from '@/lib/api';
import { computeSha256Hex, decryptBytesAesGcm, formatBytes, isGirGitEncryptedPayload } from '@/lib/crypto';

export default function JobDownloadPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { data: job, isLoading, error } = useJobPolling(jobId);

  const [password, setPassword] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [expectedSha, setExpectedSha] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return window.sessionStorage.getItem('girgit:lastOriginalSha256');
    }
    return null;
  });
  const [verifyResult, setVerifyResult] = useState<{
    status: 'idle' | 'verifying' | 'matched' | 'mismatch' | 'error';
    message?: string;
    decodedSha?: string;
  }>({ status: 'idle' });

  const resolveOutput = async (blob: Blob, filename: string) => {
    if (password.length > 0) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (isGirGitEncryptedPayload(bytes)) {
        const plain = await decryptBytesAesGcm(bytes, password);
        return {
          blob: new Blob([plain.buffer as ArrayBuffer], { type: 'application/octet-stream' }),
          filename: filename.replace(/\.enc$/i, ''),
        };
      }
    }
    return { blob, filename };
  };

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const { blob, filename } = await downloadJobOutput(jobId);
      const resolved = await resolveOutput(blob, filename);
      const url = URL.createObjectURL(resolved.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resolved.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(
        err instanceof ApiClientError
          ? `${err.code} (${err.status}): ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Download failed.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleOriginalFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const hash = await computeSha256Hex(file);
    setExpectedSha(hash);
  };

  const handleVerify = async () => {
    setVerifyResult({ status: 'verifying' });
    try {
      const { blob, filename } = await downloadJobOutput(jobId);
      const resolved = await resolveOutput(blob, filename);
      const decodedSha = await computeSha256Hex(resolved.blob);

      if (!expectedSha) {
        setVerifyResult({
          status: 'error',
          decodedSha,
          message: `Output SHA-256: ${decodedSha}. Select the original file below to compare.`,
        });
        return;
      }

      if (decodedSha === expectedSha) {
        setVerifyResult({
          status: 'matched',
          decodedSha,
          message: `Byte-for-byte SHA-256 match! (${decodedSha})`,
        });
      } else {
        setVerifyResult({
          status: 'mismatch',
          decodedSha,
          message: `SHA-256 mismatch! Expected ${expectedSha}, got ${decodedSha}.`,
        });
      }
    } catch (err) {
      setVerifyResult({
        status: 'error',
        message: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  };

  return (
    <section className="mx-auto w-full max-w-[600px] px-6 pt-12">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5c6359] hover:text-[#1c221b]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Converter</span>
      </Link>

      <h1 className="font-editorial mt-4 text-[42px] leading-none text-[#1c221b]">
        Job Status &amp; Download
      </h1>
      <p className="mt-2 font-mono text-[12px] text-[#6b7368]">ID: {jobId}</p>

      <div className="mt-6 rounded border border-[#cfd6c6] bg-[#f9f9f4] p-6">
        {isLoading && (
          <div className="flex items-center gap-2 text-[13px] text-[#5c6359]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading job status…</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded border border-[#d6a39a] bg-[#fbf0ee] p-3 text-[12px] text-[#7a2e22]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                {error instanceof ApiClientError ? `${error.code} (${error.status})` : 'ERROR'}
              </p>
              <p>{error instanceof Error ? error.message : 'Unable to fetch job.'}</p>
            </div>
          </div>
        )}

        {job && (
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#dde3d4] pb-4">
              <div>
                <p className="text-[14px] font-semibold text-[#1c221b]">{job.file_name}</p>
                <p className="text-[12px] text-[#6b7368]">
                  {job.file_size > 0 ? formatBytes(job.file_size) : 'Size pending'} • Created{' '}
                  {new Date(job.created_at).toLocaleString()}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium capitalize ${
                  job.status === 'completed'
                    ? 'bg-[#d8e7cb] text-[#26461f]'
                    : job.status === 'failed'
                      ? 'bg-[#f4d8d3] text-[#7a2e22]'
                      : 'bg-[#e3e8da] text-[#455042]'
                }`}
              >
                {(job.status === 'pending' || job.status === 'processing') && (
                  <Loader2 className="h-3 w-3 animate-spin" />
                )}
                {job.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                {job.status}
              </span>
            </div>

            {(job.status === 'pending' || job.status === 'processing') && (
              <div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#dce3d3]">
                  <div
                    className="h-full rounded-full bg-[#2f482b] transition-all duration-300"
                    style={{ width: `${job.progress ?? (job.status === 'processing' ? 60 : 25)}%` }}
                  />
                </div>
                <p className="mt-2 text-[12px] text-[#6b7368]">
                  Polling <code className="font-mono">GET /api/jobs/{jobId}</code> every 1s…
                </p>
              </div>
            )}

            {job.status === 'completed' && (
              <>
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-[#525a4f]">
                    Optional AES-256-GCM password (if file was encrypted before encoding)
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank if not password-protected"
                    className="w-full rounded border border-[#cfd6c6] bg-white px-3 py-2 text-[13px]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={downloading}
                    className="inline-flex items-center gap-2 rounded bg-[#2f482b] px-4 py-2.5 text-[13px] font-medium text-white transition hover:bg-[#243821] disabled:opacity-60"
                  >
                    {downloading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    <span>Download File</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifyResult.status === 'verifying'}
                    className="inline-flex items-center gap-2 rounded border border-[#2f482b] bg-white px-4 py-2.5 text-[13px] font-medium text-[#2f482b] transition hover:bg-[#eef2e7]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {verifyResult.status === 'verifying' ? 'Verifying…' : 'Verify SHA-256'}
                    </span>
                  </button>
                </div>

                <div className="rounded border border-[#dde3d4] bg-[#eef2e7]/70 p-3.5 text-[12px]">
                  <p className="font-medium text-[#1c221b]">Round-Trip SHA-256 Verification</p>
                  <p className="mt-1 text-[#5c6359]">
                    {expectedSha
                      ? `Expected SHA-256: ${expectedSha}`
                      : 'Select the original file to compute its SHA-256 for comparison:'}
                  </p>
                  <input
                    type="file"
                    onChange={handleOriginalFileSelect}
                    className="mt-2 block text-[11px] text-[#525a4f]"
                  />
                </div>

                {downloadError && (
                  <p className="rounded border border-[#d6a39a] bg-[#fbf0ee] p-3 text-[12px] text-[#7a2e22]">
                    {downloadError}
                  </p>
                )}

                {verifyResult.status !== 'idle' && verifyResult.message && (
                  <div
                    role="status"
                    className={`rounded p-3 text-[12px] ${
                      verifyResult.status === 'matched'
                        ? 'border border-[#b8d1a3] bg-[#d8e7cb] text-[#23411d]'
                        : verifyResult.status === 'mismatch'
                          ? 'border border-[#d6a39a] bg-[#fbf0ee] text-[#7a2e22]'
                          : 'border border-[#cfd6c6] bg-[#eef2e7] text-[#455042]'
                    }`}
                  >
                    {verifyResult.message}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
