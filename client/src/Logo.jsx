export function LogoIcon({ className = 'w-9 h-9' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="scident-bg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0B6E6E" />
          <stop offset="0.6" stopColor="#084F4F" />
          <stop offset="1" stopColor="#042F2E" />
        </linearGradient>
        <linearGradient id="scident-accent" x1="8" y1="8" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="0.5" stopColor="#2DD4BF" />
          <stop offset="1" stopColor="#5EEAD4" />
        </linearGradient>
        <filter id="glow" x="-2" y="-2" width="40" height="40" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#0B6E6E" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Rounded squircle background */}
      <rect width="36" height="36" rx="10" fill="url(#scident-bg)" filter="url(#glow)" />

      {/* Subtle border highlight */}
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="white"
        strokeOpacity="0.12"
        strokeWidth="1.5"
      />

      {/* SciDentAi stylized S + Neural Core */}
      <path
        d="M23 11C21.4 9.8 19.3 9.2 17 9.2C13 9.2 10.5 11.2 10.5 14.2C10.5 17.8 15 18 16.8 19C18.8 20 19.5 21 19.5 22.5C19.5 24.5 17.5 25.8 15 25.8C12.4 25.8 10.5 24.6 9.5 23.4"
        stroke="url(#scident-accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* AI Pulse Nodes */}
      <circle cx="24" cy="22" r="2.2" fill="#38BDF8" />
      <circle cx="24" cy="22" r="1" fill="#FFFFFF" />
      <circle cx="12" cy="11.5" r="1.6" fill="#5EEAD4" />

      {/* Neural Link Connection */}
      <path
        d="M21.8 22L18.5 19.5"
        stroke="#38BDF8"
        strokeWidth="1.2"
        strokeDasharray="1.5 1.5"
        strokeOpacity="0.8"
      />
    </svg>
  );
}

export function Brand({ size = 'md' }) {
  const isSm = size === 'sm';
  return (
    <div className="flex items-center gap-2.5">
      <LogoIcon className={isSm ? 'h-8 w-8 shrink-0' : 'h-9 w-9 shrink-0'} />
      <div className="flex flex-col">
        <span
          className={`font-bold leading-tight tracking-tight text-ink ${isSm ? 'text-sm' : 'text-base'
            }`}
        >
          Daily Work Updates
        </span>
        <span className="text-[10px] font-medium tracking-wide text-slate-500">
          powered by{' '}
          <span className="font-semibold text-brand tracking-normal">SciDentAi</span>
        </span>
      </div>
    </div>
  );
}
export default Brand;
