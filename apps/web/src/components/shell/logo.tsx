import { BRAND } from '@/lib/brand';

/** The logo mark: one input on the left spreading into three outputs on the right. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={BRAND.name}
      className="shrink-0 drop-shadow-[0_4px_10px_rgba(37,99,235,.25)]"
    >
      <defs>
        <linearGradient id="lumora-g" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2563EB" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#lumora-g)" />
      <g fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
        <path d="M18 24C26 24 26 12 33 12" />
        <path d="M18 24H33" />
        <path d="M18 24C26 24 26 36 33 36" />
      </g>
      <g fill="#fff">
        <circle cx="14" cy="24" r="4.5" />
        <circle cx="36" cy="12" r="3" />
        <circle cx="36" cy="24" r="3" />
        <circle cx="36" cy="36" r="3" />
      </g>
    </svg>
  );
}

/** Product mark plus the wordmark. */
export function Logo({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      {!compact && (
        <div className="leading-tight">
          <p className="font-display text-[19px] font-bold tracking-tight text-ink">{BRAND.name}</p>
          <p className="font-label text-[11px] text-muted">{BRAND.tagline}</p>
        </div>
      )}
    </div>
  );
}
