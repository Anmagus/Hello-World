export function LoneStar({ size = 64 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="#16324f" />
      <polygon fill="#f4d27a" points="32,8 38.2,24.2 55,25.2 42,35.4 46,52 32,43 18,52 22,35.4 9,25.2 25.8,24.2" />
    </svg>
  );
}

export function CowboyHat({ size = 72 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 80 64" aria-hidden="true">
      <ellipse cx="40" cy="50" rx="32" ry="8" fill="#6a3b22" />
      <path fill="#8d4b2c" d="M10 46c6-2 12-10 18-12 4-1 6 2 12 2s8-3 12-2c6 2 12 10 18 12-4 6-14 5-24 5H28c-8 0-16 1-18-5z" />
      <path fill="#c47a45" d="M24 40c3-12 8-18 16-18s13 6 16 18c-6 2-10 3-16 3s-10-1-16-3z" />
      <path fill="#f0c48a" d="M30 38c2-7 5-10 10-10s8 3 10 10c-3 1-7 2-10 2s-7-1-10-2z" />
      <rect x="30" y="27" width="20" height="6" rx="2" fill="#4d2916" />
      <rect x="32" y="28.5" width="16" height="2" rx="1" fill="#e7b15a" />
    </svg>
  );
}

export function CowboyBoot({ size = 72 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path fill="#5c3317" d="M22 4h14c3 0 5 2 5 5v24l12 6c5 3 7 8 5 13l-2 8H16c-2-4-3-8-1-13 1-3 4-5 8-7l5-2V9c0-3 2-5 4-5z" />
      <path fill="#8a5a32" d="M24 8h12c1 0 2 1 2 2v22l10 5c3 2 4 4 3 7H20c-1-3 0-5 3-7l7-3V10c0-1 1-2 2-2z" />
      <path fill="#e7c48a" d="M26 16h10v3H26zm0 7h10v3H26z" />
      <path fill="#3d2412" d="M18 52h36v5c0 2-2 3-4 3H20c-2 0-3-1-2-3v-5z" />
    </svg>
  );
}

export function Cactus({ size = 72 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="18" y="50" width="28" height="8" rx="3" fill="#c4a574" />
      <path fill="#2f6b45" d="M27 16c0-6 4-10 8-10s6 3 6 8v28H27V16z" />
      <path fill="#3e8a58" d="M27 26c-8 0-12-1-12-7 0-4 3-6 6-6 4 0 6 3 6 7v6z" />
      <path fill="#256b40" d="M39 30c8 0 12 1 12 7 0 4-3 6-6 6-4 0-6-3-6-7v-6z" />
      <circle cx="33" cy="24" r="1.3" fill="#e7f6ec" />
      <circle cx="37" cy="32" r="1.3" fill="#e7f6ec" />
      <circle cx="32" cy="38" r="1.2" fill="#d6ecdc" />
    </svg>
  );
}

export function CheckMark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 17.5 12.5 24 26 8" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SunCloud({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="22" cy="22" r="9" fill="#e7b15a" />
      <path stroke="#b8751e" strokeWidth="3" strokeLinecap="round" d="M22 6v5M22 33v5M7 22H2M42 22h-5M10 10l3.5 3.5M34 34l-3.5-3.5M10 34l3.5-3.5M34 10l-3.5 3.5" />
      <path fill="#ffffff" stroke="#16324f" strokeWidth="3" d="M26 50h24a9 9 0 0 0 .2-18A11 11 0 0 0 30 20a8 8 0 0 0-4 30z" />
    </svg>
  );
}
