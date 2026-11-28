export function ChameleonLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Curled tail & body */}
      <path
        d="M8 23.5C5.2 23.5 3.5 21.5 3.5 19C3.5 16.2 5.8 14.5 8.5 14.5C10.2 14.5 11.4 15.6 11.4 17C11.4 18.2 10.4 19 9.3 19C8.4 19 7.8 18.4 7.8 17.6"
        stroke="#2F482B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M9 23.5C12.5 24.5 17.5 24.5 22.5 22.5C26.5 20.9 29.8 18.2 31 15.2C31.6 13.7 30.8 11.6 28.8 11C26.5 10.3 23.8 11.1 21.5 12.2C18.5 13.7 14.8 13.5 11.5 15.5C9.5 16.7 8.2 19.5 9 23.5Z"
        fill="#6D8F54"
        stroke="#2F482B"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Dorsal crest */}
      <path
        d="M14 13.5L15.5 10.5L17.5 12.8L19.8 9.8L21.5 12.2"
        stroke="#2F482B"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Eye */}
      <circle cx="26.5" cy="14.5" r="2.6" fill="#F9F9F4" stroke="#2F482B" strokeWidth="1.6" />
      <circle cx="27" cy="14.5" r="1" fill="#2F482B" />
      {/* Legs */}
      <path
        d="M15 23.8L14 27.5M23.5 22L24.8 26.2"
        stroke="#2F482B"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
