'use client';

import { X } from 'lucide-react';
import { useState } from 'react';

export function Footer() {
  const [modal, setModal] = useState<'privacy' | 'help' | null>(null);

  return (
    <>
      <footer className="mx-auto mt-16 w-full max-w-[1040px] px-6 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#2f482b]/40 pt-5 text-[12px] text-[#7a8277]">
          <span className="font-semibold text-[#2c332b]">GirGit</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setModal('privacy')}
              className="transition hover:text-[#1c221b]"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setModal('help')}
              className="transition hover:text-[#1c221b]"
            >
              Help
            </button>
            <span>© 2026</span>
          </div>
        </div>
      </footer>

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4"
          onClick={() => setModal(null)}
        >
          <div
            className="relative w-full max-w-md rounded border border-[#cfd6c6] bg-[#f9f9f4] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setModal(null)}
              aria-label="Close"
              className="absolute right-4 top-4 rounded p-1 text-[#70786c] hover:bg-[#e9eee2]"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-editorial text-2xl text-[#1c221b]">
              {modal === 'privacy' ? 'Local-first privacy' : 'Need help?'}
            </h3>
            {modal === 'privacy' ? (
              <p className="mt-3 text-[13px] leading-relaxed text-[#525a4f]">
                GirGit runs on your local machine. Optional AES-256-GCM encryption happens
                entirely in your browser via Web Crypto before the file is sent to your local
                Rust encoder. No external servers, no tracking, no database.
              </p>
            ) : (
              <div className="mt-3 space-y-2 text-[13px] leading-relaxed text-[#525a4f]">
                <p>
                  <strong>Encode:</strong> Upload any file (up to 2 GB). GirGit writes a 128-byte
                  VENC header with SHA-256 checksum and encodes pixels losslessly (CRF 0).
                </p>
                <p>
                  <strong>Decode:</strong> Upload the exact original MP4/video without
                  re-encoding. Use the Verify button on the job page to confirm a 100% SHA-256
                  byte-for-byte match.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
