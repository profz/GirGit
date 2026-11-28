import Link from 'next/link';
import { ConverterCard } from '@/components/ConverterCard';

export default function DecodePage() {
  return (
    <section className="mx-auto w-full max-w-[1040px] px-6 pt-10">
      <div className="mx-auto mb-8 max-w-[540px]">
        <p className="text-[12px] font-medium uppercase tracking-wider text-[#6b7368]">
          Lossless Video Decoder
        </p>
        <h1 className="font-editorial mt-1 text-[44px] leading-none text-[#1c221b]">
          Decode video to file
        </h1>
        <p className="mt-2 text-[13px] text-[#5c6359]">
          Recover the original file byte-for-byte from a GirGit VENC video, or{' '}
          <Link href="/encode" className="font-medium text-[#2f482b] underline underline-offset-2">
            encode a new file
          </Link>
          .
        </p>
      </div>

      <ConverterCard initialMode="decode" />
    </section>
  );
}
