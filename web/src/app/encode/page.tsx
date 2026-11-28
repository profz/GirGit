import Link from 'next/link';
import { ConverterCard } from '@/components/ConverterCard';

export default function EncodePage() {
  return (
    <section className="mx-auto w-full max-w-[1040px] px-6 pt-10">
      <div className="mx-auto mb-8 max-w-[540px]">
        <p className="text-[12px] font-medium uppercase tracking-wider text-[#6b7368]">
          Lossless Video Encoder
        </p>
        <h1 className="font-editorial mt-1 text-[44px] leading-none text-[#1c221b]">
          Encode file to video
        </h1>
        <p className="mt-2 text-[13px] text-[#5c6359]">
          Configure resolution, CRF, FPS, and pixel format, or{' '}
          <Link href="/decode" className="font-medium text-[#2f482b] underline underline-offset-2">
            switch to decode
          </Link>
          .
        </p>
      </div>

      <ConverterCard initialMode="encode" showConfigByDefault />
    </section>
  );
}
