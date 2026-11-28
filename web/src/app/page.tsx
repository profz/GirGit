import { ConverterCard } from '@/components/ConverterCard';
import { HeroIllustration } from '@/components/HeroIllustration';

export default function HomePage() {
  return (
    <section className="mx-auto w-full max-w-[1040px] px-6 pt-12">
      {/* Hero Row */}
      <div className="mx-auto mb-12 grid max-w-[820px] grid-cols-1 items-center gap-8 md:grid-cols-2">
        <div>
          <h1 className="font-editorial text-[56px] leading-[0.95] text-[#1c221b] sm:text-[64px]">
            Hide in
            <br />
            plain sight.
          </h1>
          <p className="mt-4 max-w-[270px] text-[13px] leading-relaxed text-[#6b7368]">
            Encrypt files into videos. Decrypt them when you need them.
          </p>
        </div>

        <div className="flex justify-center md:justify-end">
          <HeroIllustration />
        </div>
      </div>

      {/* Main Converter Card */}
      <ConverterCard initialMode="encode" />
    </section>
  );
}
