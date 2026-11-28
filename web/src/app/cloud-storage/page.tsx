import Link from 'next/link';
import { AlertCircle, ArrowRight } from 'lucide-react';

export default function CloudStoragePage() {
  return (
    <section className="mx-auto w-full max-w-[560px] px-6 pt-12">
      <h1 className="font-editorial text-[52px] leading-[0.98] text-[#1c221b] sm:text-[58px]">
        Want free cloud
        <br />
        storage?
      </h1>
      <p className="mt-4 text-[13px] text-[#6b7368]">
        Back up your GirGit videos without changing the original files.
      </p>

      {/* YouTube warning box */}
      <div className="mt-7 flex items-start gap-3 rounded border border-[#d5c199] bg-[#f3ead7] p-4 text-[13px] text-[#695224]">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#8a6a2a]" />
        <div>
          <p className="font-semibold">YouTube is not supported</p>
          <p className="mt-1 text-[12px] leading-relaxed text-[#745b2b]">
            YouTube re-encodes videos and removes GirGit&apos;s encrypted data. Even unlisted
            uploads cannot be used to recover your files.
          </p>
        </div>
      </div>

      {/* Use a cloud drive instead card */}
      <div className="mt-5 rounded border border-[#cfd6c6] bg-[#f9f9f4] p-6">
        <h2 className="text-[15px] font-semibold text-[#1c221b]">Use a cloud drive instead</h2>

        <ol className="mt-5 space-y-5">
          <li className="flex items-start gap-4">
            <span className="font-editorial text-[20px] leading-none text-[#8b9882]">1</span>
            <div>
              <p className="text-[13px] font-semibold text-[#1c221b]">Encrypt &amp; download</p>
              <p className="mt-0.5 text-[12px] text-[#6b7368]">
                Save your GirGit video. Keep the password separately.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span className="font-editorial text-[20px] leading-none text-[#8b9882]">2</span>
            <div>
              <p className="text-[13px] font-semibold text-[#1c221b]">Upload the original file</p>
              <p className="mt-0.5 text-[12px] text-[#6b7368]">
                Use Google Drive, Dropbox, or OneDrive within its free quota. Don&apos;t edit or
                compress the video.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span className="font-editorial text-[20px] leading-none text-[#8b9882]">3</span>
            <div>
              <p className="text-[13px] font-semibold text-[#1c221b]">Test recovery</p>
              <p className="mt-0.5 text-[12px] text-[#6b7368]">
                Download the original, open Decrypt video, and enter your password. Keep a local
                backup too.
              </p>
            </div>
          </li>
        </ol>

        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded bg-[#2f482b] px-4 py-2.5 text-[12px] font-medium text-white transition hover:bg-[#243821]"
        >
          <span>Open converter</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <p className="mt-5 text-[11px] text-[#7a8277]">
        Unlisted is not private: anyone with a YouTube video&apos;s link can view and reshare it.
      </p>
    </section>
  );
}
