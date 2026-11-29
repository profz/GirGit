export function ChameleonLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M31 18C18 15 7 24 7 37c0 12 9 20 19 20 9 0 15-6 15-13 0-7-5-12-11-12-5 0-9 4-9 8 0 4 3 6 6 6h3v-6h-3c0-1 1-2 3-2 3 0 5 2 5 6 0 4-4 7-9 7-7 0-13-6-13-14 0-9 8-15 17-13l12 4 11 12 7-5-8-11-21-6Z"
        fill="#345a43"
      />
      <path d="m26 23 12-13 13 2 7-8 10 15 8 10-19 9H37L26 23Z" fill="#345a43" />
      <path d="m38 10 13 2 7-8 2 20-17 8-17-9 12-13Z" fill="#b4c68a" />
      <path d="m43 32 17-8 16 5-19 9H37l6-6Z" fill="#80965b" />
      <path
        d="m42 36-2 9h9m10-10 4 9h9"
        stroke="#345a43"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="64" cy="23" r="3" fill="#f8faf2" />
      <circle cx="65" cy="23" r="1.3" fill="#293d2e" />
    </svg>
  );
}
