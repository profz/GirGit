import { FileText, Lock, Play } from 'lucide-react';
import { ChameleonLogo } from './ChameleonLogo';

export function HeroIllustration() {
  return (
    <div className="relative mx-auto flex h-[210px] w-[300px] items-center justify-center select-none">
      {/* Left tilted coral card (.anything) */}
      <div className="absolute left-3 top-6 flex h-[142px] w-[108px] -rotate-[13deg] flex-col justify-between rounded-sm border border-[#2f482b]/70 bg-[#e6a587] p-3 shadow-sm">
        <div className="space-y-2">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2f482b]/40 bg-[#f1c0a8]/60">
            <FileText className="h-4 w-4 text-[#2f482b]" />
          </div>
          <div className="space-y-1 pt-1">
            <div className="h-[2px] w-14 bg-[#2f482b]/35" />
            <div className="h-[2px] w-10 bg-[#2f482b]/35" />
            <div className="h-[2px] w-12 bg-[#2f482b]/35" />
          </div>
        </div>
        <span className="font-mono text-[11px] font-medium text-[#2c332b]">.anything</span>
      </div>

      {/* Center slate-blue checkerboard card (.enc) */}
      <div className="absolute left-[96px] top-3 z-10 flex h-[142px] w-[108px] -rotate-[2deg] flex-col justify-between rounded-sm border border-[#2f482b]/75 bg-[#8ca3be] p-3 shadow-sm">
        <div className="mx-auto mt-1 grid grid-cols-5 gap-[2px] opacity-75">
          {Array.from({ length: 25 }).map((_, idx) => (
            <span
              key={idx}
              className={`h-2.5 w-2.5 ${
                (idx + Math.floor(idx / 5)) % 2 === 0 ? 'bg-[#2f482b]/70' : 'bg-transparent'
              }`}
            />
          ))}
        </div>
        <span className="font-mono text-[11px] font-medium text-[#1c221b]">.enc</span>
      </div>

      {/* Right tilted lime-green video card (.mp4) */}
      <div className="absolute right-3 top-6 z-20 flex h-[142px] w-[108px] rotate-[10deg] flex-col justify-between rounded-sm border border-[#2f482b]/80 bg-[#d5e082] p-3 shadow-sm">
        <div className="flex flex-1 items-center justify-center">
          <div className="flex h-9 w-11 items-center justify-center rounded border border-[#2f482b]/60 bg-[#e2eb9e]">
            <Play className="h-4 w-4 fill-none text-[#2f482b]" />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium text-[#1c221b]">.mp4</span>
          <Lock className="h-3 w-3 text-[#2f482b]" />
        </div>
      </div>

      {/* Circular GirGit badge in front */}
      <div className="absolute bottom-3 left-1/2 z-30 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#2f482b] bg-[#f9f9f4] shadow-md">
        <ChameleonLogo className="h-9 w-9" />
      </div>
    </div>
  );
}
