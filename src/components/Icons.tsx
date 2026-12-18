import React from 'react';

export function AmbrelLogoMark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ambrelGoldGrad" x1="0" y1="0" x2="28" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f4d898" />
          <stop offset="100%" stopColor="#c8913f" />
        </linearGradient>
      </defs>
      <path d="M5.2 20L10.6 2H14.5L9.1 20H5.2Z" fill="url(#ambrelGoldGrad)" />
      <path d="M12.2 20L17.6 2H21.5L16.1 20H12.2Z" fill="url(#ambrelGoldGrad)" fillOpacity="0.88" />
      <path d="M19.2 20L23.4 6H27.1L22.9 20H19.2Z" fill="url(#ambrelGoldGrad)" fillOpacity="0.68" />
    </svg>
  );
}

export function EyebrowRing() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      style={{ width: '14px', height: '14px' }}
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="5.5" stroke="#e7bd64" strokeWidth="1.5" />
      <circle cx="7" cy="7" r="2" fill="#f7e6c4" fillOpacity="0.85" />
    </svg>
  );
}
