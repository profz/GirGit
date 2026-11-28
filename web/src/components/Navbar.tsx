'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { ChameleonLogo } from './ChameleonLogo';
import { HowItWorksModal } from './HowItWorksModal';
import { useHealthCheck } from '@/hooks/useJobPolling';

export function Navbar() {
  const pathname = usePathname();
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const { data: health, isError } = useHealthCheck();

  const isConverterActive =
    pathname === '/' || pathname.startsWith('/encode') || pathname.startsWith('/decode');
  const isCloudActive = pathname.startsWith('/cloud-storage');

  const backendOnline = Boolean(health?.ok) && !isError;

  return (
    <>
      <header className="mx-auto w-full max-w-[1040px] px-6 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2f482b]/40 pb-4">
          <Link href="/" className="flex items-center gap-2 text-[#1c221b] transition hover:opacity-85">
            <ChameleonLogo className="h-6 w-6" />
            <span className="text-[15px] font-semibold tracking-tight">GirGit</span>
          </Link>

          <nav className="flex items-center gap-6 text-[13px]">
            <Link
              href="/"
              className={`transition ${
                isConverterActive
                  ? 'font-medium text-[#1c221b]'
                  : 'text-[#6c7469] hover:text-[#1c221b]'
              }`}
            >
              Converter
            </Link>
            <Link
              href="/cloud-storage"
              className={`transition ${
                isCloudActive
                  ? 'font-medium text-[#1c221b]'
                  : 'text-[#6c7469] hover:text-[#1c221b]'
              }`}
            >
              Free cloud storage?
            </Link>
            <button
              type="button"
              onClick={() => setHowItWorksOpen(true)}
              className="text-[#6c7469] transition hover:text-[#1c221b]"
            >
              How it works
            </button>
          </nav>

          <Link
            href="/encode"
            title={
              backendOnline
                ? 'Rust API server connected (GET /api/health OK)'
                : 'Local Rust server offline — start crates/server on port 3001'
            }
            className="inline-flex items-center gap-2 rounded-full border border-[#8e9887] bg-[#f9f9f4] px-3.5 py-1.5 text-[12px] font-medium text-[#2c332b] transition hover:border-[#2f482b] hover:bg-[#eef2e7]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                backendOnline ? 'bg-[#3d7a36]' : 'bg-[#b37b2c]'
              }`}
            />
            <span>{backendOnline ? 'Local only' : 'Server offline'}</span>
            <ArrowRight className="h-3 w-3 text-[#5c6359]" />
          </Link>
        </div>
      </header>

      <HowItWorksModal open={howItWorksOpen} onClose={() => setHowItWorksOpen(false)} />
    </>
  );
}
