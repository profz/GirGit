'use client';

import { Check, HelpCircle, X } from 'lucide-react';
import { useEffect } from 'react';

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-it-works-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[460px] rounded border border-[#cfd6c6] bg-[#f9f9f4] p-7 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-5 top-5 rounded p-1 text-[#70786c] transition hover:bg-[#e9eee2] hover:text-[#1c221b]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#d0d9c6] bg-[#eef2e7] text-[#3a5435]">
          <HelpCircle className="h-4 w-4" />
        </div>

        <h2
          id="how-it-works-title"
          className="font-editorial text-[28px] leading-tight text-[#1c221b]"
        >
          Privacy, in three simple steps.
        </h2>

        <div className="mt-5 space-y-4 text-[13px] leading-relaxed text-[#525a4f]">
          <div>
            <p>
              <strong className="font-semibold text-[#1c221b]">01. Choose your files.</strong> Add
              any file up to 2 GB and optionally set a password of at least 8 characters.
            </p>
          </div>
          <div>
            <p>
              <strong className="font-semibold text-[#1c221b]">02. Create your cover.</strong>{' '}
              GirGit optionally encrypts your file with AES-256-GCM in your browser, then packages
              every byte losslessly inside a downloadable MP4 video with a verified VENC header.
            </p>
          </div>
          <div>
            <p>
              <strong className="font-semibold text-[#1c221b]">03. Bring them back.</strong> Choose{' '}
              <span className="font-medium text-[#1c221b]">Decrypt video</span>, select the original
              GirGit video, and enter your password (if set) to recover the exact original file
              byte-for-byte.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded border border-[#d8e0cd] bg-[#eff3e8] p-3.5 text-[12px] leading-relaxed text-[#4f594c]">
          Keep the original video. Video editors, social platforms, and compression services can
          remove the encoded pixel data. Share it as a file, not a video upload.
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded bg-[#2f482b] px-4 py-2.5 text-[13px] font-medium text-white transition hover:bg-[#243821]"
        >
          <span>Got it</span>
          <Check className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
