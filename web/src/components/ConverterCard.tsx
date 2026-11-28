'use client';

import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  Loader2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import {
  createDefaultEncodeConfig,
  EncodeConfig,
  JobKind,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
} from '@/app/types';
import { useJobPolling } from '@/hooks/useJobPolling';
import {
  ApiClientError,
  downloadJobOutput,
  submitDecodeJob,
  submitEncodeJob,
} from '@/lib/api';
import {
  computeSha256Hex,
  decryptBytesAesGcm,
  encryptFileAesGcm,
  formatBytes,
  isGirGitEncryptedPayload,
} from '@/lib/crypto';

interface ConverterCardProps {
  initialMode?: JobKind;
  showConfigByDefault?: boolean;
}

export function ConverterCard({
  initialMode = 'encode',
  showConfigByDefault = false,
}: ConverterCardProps) {
  const [mode, setMode] = useState<JobKind>(initialMode);
  const [file, setFile] = useState<File | null>(null);
  const [originalSha256, setOriginalSha256] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(showConfigByDefault);
  const [config, setConfig] = useState<EncodeConfig>(() => createDefaultEncodeConfig());
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{
    code: string;
    message: string;
    status?: number;
  } | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<{
    status: 'idle' | 'verifying' | 'matched' | 'mismatch' | 'error';
    message?: string;
    decodedSha?: string;
  }>({ status: 'idle' });
  const [downloading, setDownloading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { data: polledJob, error: pollError } = useJobPolling(activeJobId);

  const handleModeChange = (nextMode: JobKind) => {
    setMode(nextMode);
    setFile(null);
    setErrorBanner(null);
    setActiveJobId(null);
    setVerifyState({ status: 'idle' });
  };

  const acceptAndSetFile = async (selected: File | null) => {
    setErrorBanner(null);
    setVerifyState({ status: 'idle' });

    if (!selected) {
      setFile(null);
      return;
    }

    if (selected.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setErrorBanner({
        code: 'PAYLOAD_TOO_LARGE',
        message: `File exceeds the ${MAX_UPLOAD_MB} MB upload limit (${formatBytes(selected.size)}).`,
        status: 413,
      });
      return;
    }

    setFile(selected);
    setConfig((prev) => ({
      ...prev,
      file_name: selected.name.slice(0, 64),
    }));

    if (mode === 'encode') {
      try {
        const hash = await computeSha256Hex(selected);
        setOriginalSha256(hash);
        if (typeof window !== 'undefined') {
          window.sessionStorage.setItem('girgit:lastOriginalSha256', hash);
          window.sessionStorage.setItem('girgit:lastOriginalName', selected.name);
        }
      } catch {
        // Non-fatal if Web Crypto unavailable
      }
    }
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    void acceptAndSetFile(selected);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    void acceptAndSetFile(dropped);
  };

  const passwordInvalid = password.length > 0 && password.length < 8;
  const canSubmit = Boolean(file) && !submitting && !passwordInvalid;

  const handleSubmit = async () => {
    if (!file || passwordInvalid) return;
    setErrorBanner(null);
    setVerifyState({ status: 'idle' });
    setSubmitting(true);

    try {
      if (mode === 'encode') {
        const payloadFile =
          password.length >= 8 ? await encryptFileAesGcm(file, password) : file;
        const job = await submitEncodeJob(payloadFile, {
          ...config,
          file_name: payloadFile.name.slice(0, 64),
        });
        setActiveJobId(job.id);
      } else {
        const job = await submitDecodeJob(file);
        setActiveJobId(job.id);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner({
          code: err.code,
          message: err.message,
          status: err.status,
        });
      } else {
        setErrorBanner({
          code: 'REQUEST_FAILED',
          message: err instanceof Error ? err.message : 'Unexpected error submitting job.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resolveDecodedBlob = async (blob: Blob, fallbackName: string) => {
    if (mode === 'decode' && password.length > 0) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      if (isGirGitEncryptedPayload(buf)) {
        const decrypted = await decryptBytesAesGcm(buf, password);
        const cleanName = fallbackName.replace(/\.enc$/i, '');
        return {
          blob: new Blob([decrypted.buffer as ArrayBuffer], { type: 'application/octet-stream' }),
          filename: cleanName,
        };
      }
    }
    return { blob, filename: fallbackName };
  };

  const handleDownload = async () => {
    if (!activeJobId) return;
    setDownloading(true);
    setErrorBanner(null);
    try {
      const { blob, filename } = await downloadJobOutput(activeJobId);
      const resolved = await resolveDecodedBlob(blob, filename);
      const url = URL.createObjectURL(resolved.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resolved.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner({
        code: err instanceof ApiClientError ? err.code : 'DOWNLOAD_FAILED',
        message: err instanceof Error ? err.message : 'Failed to download output.',
        status: err instanceof ApiClientError ? err.status : undefined,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleVerifyRoundTrip = async () => {
    if (!activeJobId) return;
    setVerifyState({ status: 'verifying' });
    try {
      const { blob, filename } = await downloadJobOutput(activeJobId);
      const resolved = await resolveDecodedBlob(blob, filename);
      const decodedSha = await computeSha256Hex(resolved.blob);
      const expectedSha =
        originalSha256 ??
        (typeof window !== 'undefined'
          ? window.sessionStorage.getItem('girgit:lastOriginalSha256')
          : null);

      if (!expectedSha) {
        setVerifyState({
          status: 'error',
          decodedSha,
          message: `Decoded SHA-256: ${decodedSha.slice(0, 16)}… (No original file hash in session to compare against.)`,
        });
        return;
      }

      if (decodedSha === expectedSha) {
        setVerifyState({
          status: 'matched',
          decodedSha,
          message: `SHA-256 verified! Exact byte-for-byte match (${decodedSha.slice(0, 16)}…).`,
        });
      } else {
        setVerifyState({
          status: 'mismatch',
          decodedSha,
          message: `SHA-256 mismatch! Expected ${expectedSha.slice(0, 12)}…, got ${decodedSha.slice(0, 12)}….`,
        });
      }
    } catch (err) {
      setVerifyState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  };

  const activeStatus = polledJob?.status ?? (activeJobId ? 'pending' : null);

  return (
    <div className="mx-auto w-full max-w-[540px] rounded border border-[#cfd6c6] bg-[#f9f9f4] shadow-[0_8px_30px_rgb(35,50,30,0.06)]">
      {/* Top Tabs */}
      <div className="flex items-center gap-6 border-b border-[#dde3d4] bg-[#eef2e7]/70 px-6 pt-3">
        <button
          type="button"
          onClick={() => handleModeChange('encode')}
          className={`inline-flex items-center gap-2 border-b-2 pb-3 text-[13px] font-medium transition ${
            mode === 'encode'
              ? 'border-[#2f482b] text-[#1c221b]'
              : 'border-transparent text-[#7a8277] hover:text-[#1c221b]'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Encrypt files</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('decode')}
          className={`inline-flex items-center gap-2 border-b-2 pb-3 text-[13px] font-medium transition ${
            mode === 'decode'
              ? 'border-[#2f482b] text-[#1c221b]'
              : 'border-transparent text-[#7a8277] hover:text-[#1c221b]'
          }`}
        >
          <Unlock className="h-3.5 w-3.5" />
          <span>Decrypt video</span>
        </button>
      </div>

      {/* Card Body */}
      <div className="p-6">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`cursor-pointer rounded border border-dashed px-6 py-9 text-center transition ${
            isDragging
              ? 'border-[#2f482b] bg-[#e6ecdc]'
              : 'border-[#9fb093] bg-[#eff3e8]/65 hover:border-[#2f482b] hover:bg-[#ebf0e3]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={mode === 'decode' ? 'video/*' : undefined}
            onChange={onFileInputChange}
            className="hidden"
            aria-label={mode === 'encode' ? 'Upload file to encode' : 'Upload video to decode'}
          />

          <div className="mx-auto mb-3 flex items-center justify-center gap-2 text-[#4c5b46]">
            {mode === 'encode' ? (
              <>
                <FileText className="h-6 w-6 stroke-[1.5]" />
                <ArrowRight className="h-3.5 w-3.5 text-[#848f7e]" />
                <div className="relative rounded border border-[#7c946b] bg-[#d6e18c] p-1">
                  <Film className="h-4 w-4 text-[#2f482b]" />
                </div>
              </>
            ) : (
              <>
                <div className="relative rounded border border-[#7c946b] bg-[#d6e18c] p-1">
                  <Film className="h-4 w-4 text-[#2f482b]" />
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-[#848f7e]" />
                <FileText className="h-6 w-6 stroke-[1.5]" />
              </>
            )}
          </div>

          {file ? (
            <div className="space-y-1">
              <p className="text-[14px] font-semibold text-[#1c221b]">{file.name}</p>
              <p className="text-[12px] text-[#5c6359]">
                {formatBytes(file.size)} • Click or drop another file to replace
              </p>
              {originalSha256 && mode === 'encode' && (
                <p className="font-mono text-[11px] text-[#4c5b46]">
                  SHA-256: {originalSha256.slice(0, 20)}…
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-[14px] font-semibold text-[#1c221b]">
                {mode === 'encode' ? 'Drop your files here' : 'Drop your GirGit video here'}
              </p>
              <p className="text-[12px] text-[#5c6359]">
                or{' '}
                <span className="font-medium text-[#2f482b] underline underline-offset-2">
                  browse files
                </span>{' '}
                on your device
              </p>
              <p className="pt-1 text-[11px] text-[#848b80]">
                {mode === 'encode'
                  ? `Any file type • Up to ${MAX_UPLOAD_MB >= 1024 ? `${(MAX_UPLOAD_MB / 1024).toFixed(0)} GB` : `${MAX_UPLOAD_MB} MB`}`
                  : `Original lossless video (.mp4 / .mkv / .webm) • Up to ${MAX_UPLOAD_MB >= 1024 ? `${(MAX_UPLOAD_MB / 1024).toFixed(0)} GB` : `${MAX_UPLOAD_MB} MB`}`}
              </p>
            </div>
          )}
        </div>

        {/* Password Field */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="girgit-password" className="text-[12px] font-semibold text-[#1c221b]">
              {mode === 'encode' ? 'Set a password (optional)' : 'Decryption password (if set)'}
            </label>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5c6359] transition hover:text-[#2f482b]"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>{showAdvanced ? 'Hide video settings' : 'Video settings'}</span>
            </button>
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8e968a]" />
            <input
              id="girgit-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters (leave blank for raw VENC)"
              className="w-full rounded border border-[#cfd6c6] bg-white py-2.5 pl-9 pr-10 text-[13px] text-[#1c221b] placeholder:text-[#9aa296] focus:border-[#2f482b] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7a8277] hover:text-[#1c221b]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {passwordInvalid && (
            <p className="mt-1 text-[11px] text-[#9e4736]">
              Password must be at least 8 characters for AES-256-GCM encryption.
            </p>
          )}
        </div>

        {/* Collapsible EncodeConfig Panel */}
        {showAdvanced && mode === 'encode' && (
          <div className="mt-4 grid grid-cols-2 gap-3 rounded border border-[#d8ddd0] bg-[#eef2e7]/60 p-3.5 text-[12px] sm:grid-cols-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#525a4f]">Width (px)</span>
              <input
                type="number"
                min={64}
                step={2}
                value={config.frame_w}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, frame_w: Number(e.target.value) || 1280 }))
                }
                className="w-full rounded border border-[#cfd6c6] bg-white px-2.5 py-1.5 text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#525a4f]">Height (px)</span>
              <input
                type="number"
                min={64}
                step={2}
                value={config.frame_h}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, frame_h: Number(e.target.value) || 720 }))
                }
                className="w-full rounded border border-[#cfd6c6] bg-white px-2.5 py-1.5 text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#525a4f]">FPS</span>
              <input
                type="number"
                min={1}
                max={120}
                value={config.fps}
                onChange={(e) => setConfig((c) => ({ ...c, fps: Number(e.target.value) || 30 }))}
                className="w-full rounded border border-[#cfd6c6] bg-white px-2.5 py-1.5 text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#525a4f]">CRF (0=lossless)</span>
              <input
                type="number"
                min={0}
                max={51}
                value={config.crf}
                onChange={(e) => setConfig((c) => ({ ...c, crf: Number(e.target.value) || 0 }))}
                className="w-full rounded border border-[#cfd6c6] bg-white px-2.5 py-1.5 text-[12px]"
              />
            </label>
            <label className="col-span-2 space-y-1 sm:col-span-2">
              <span className="block text-[11px] font-medium text-[#525a4f]">Pixel Format</span>
              <select
                value={config.pix_fmt}
                onChange={(e) => setConfig((c) => ({ ...c, pix_fmt: e.target.value }))}
                className="w-full rounded border border-[#cfd6c6] bg-white px-2.5 py-1.5 text-[12px]"
              >
                <option value="rgb24">rgb24 (lossless default)</option>
                <option value="yuv444p">yuv444p</option>
              </select>
            </label>
          </div>
        )}

        {/* Primary Action Button */}
        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded px-4 py-3 text-[13px] font-medium text-white transition ${
            canSubmit
              ? 'bg-[#2f482b] hover:bg-[#243821]'
              : 'cursor-not-allowed bg-[#9aa68e]'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Uploading &amp; starting job…</span>
            </>
          ) : (
            <>
              {mode === 'encode' ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              <span>
                {mode === 'encode' ? 'Encrypt & create video' : 'Decrypt & recover file'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </button>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[#7a8277]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Forgotten passwords cannot be recovered.</span>
        </p>

        {/* Error Banner (CONTRACT.md shape) */}
        {(errorBanner || pollError) && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded border border-[#d6a39a] bg-[#fbf0ee] p-3 text-[12px] text-[#7a2e22]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                {errorBanner?.code ?? 'JOB_POLL_ERROR'}
                {errorBanner?.status ? ` (${errorBanner.status})` : ''}
              </p>
              <p className="mt-0.5">
                {errorBanner?.message ??
                  (pollError instanceof Error ? pollError.message : 'Unable to fetch job status.')}
              </p>
            </div>
          </div>
        )}

        {/* Active Job Status Panel */}
        {activeJobId && activeStatus && (
          <div className="mt-4 rounded border border-[#cfd6c6] bg-[#eef2e7]/80 p-4 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] uppercase tracking-wide text-[#6b7368]">Job ID</span>
                <p className="font-mono text-[12px] font-medium text-[#1c221b]">{activeJobId}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                  activeStatus === 'completed'
                    ? 'bg-[#d8e7cb] text-[#26461f]'
                    : activeStatus === 'failed'
                      ? 'bg-[#f4d8d3] text-[#7a2e22]'
                      : 'bg-[#e3e8da] text-[#455042]'
                }`}
              >
                {(activeStatus === 'pending' || activeStatus === 'processing') && (
                  <Loader2 className="h-3 w-3 animate-spin" />
                )}
                {activeStatus === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                {activeStatus}
              </span>
            </div>

            {/* Progress bar */}
            {(activeStatus === 'pending' || activeStatus === 'processing') && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#d7dfd0]">
                <div
                  className="h-full rounded-full bg-[#2f482b] transition-all duration-300"
                  style={{
                    width: `${polledJob?.progress ?? (activeStatus === 'processing' ? 60 : 20)}%`,
                  }}
                />
              </div>
            )}

            {activeStatus === 'failed' && polledJob?.error && (
              <p className="mt-2 text-[#7a2e22]">{polledJob.error}</p>
            )}

            {activeStatus === 'completed' && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={downloading}
                  className="inline-flex items-center gap-1.5 rounded bg-[#2f482b] px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#243821] disabled:opacity-60"
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Download output</span>
                </button>

                <button
                  type="button"
                  onClick={handleVerifyRoundTrip}
                  disabled={verifyState.status === 'verifying'}
                  className="inline-flex items-center gap-1.5 rounded border border-[#2f482b] bg-white px-3 py-1.5 text-[12px] font-medium text-[#2f482b] transition hover:bg-[#eef2e7]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>
                    {verifyState.status === 'verifying' ? 'Verifying…' : 'Verify SHA-256'}
                  </span>
                </button>

                <Link
                  href={`/jobs/${activeJobId}/download`}
                  className="ml-auto text-[12px] font-medium text-[#2f482b] underline underline-offset-2 hover:opacity-80"
                >
                  Job details →
                </Link>
              </div>
            )}

            {verifyState.status !== 'idle' && verifyState.message && (
              <p
                className={`mt-2.5 rounded px-2.5 py-1.5 text-[11px] ${
                  verifyState.status === 'matched'
                    ? 'bg-[#d8e7cb] text-[#23411d]'
                    : verifyState.status === 'mismatch'
                      ? 'bg-[#f4d8d3] text-[#7a2e22]'
                      : 'bg-[#e7ebdf] text-[#455042]'
                }`}
              >
                {verifyState.message}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Card Footer */}
      <div className="flex items-center justify-between border-t border-[#dde3d4] bg-[#f4f6ef] px-6 py-3 text-[11px] text-[#6d756a]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#4a7c41]" />
          <span>100% on your device</span>
        </span>
        <span>Lossless VENC • AES-256-GCM</span>
      </div>
    </div>
  );
}
