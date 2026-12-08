export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="cbRing" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--accent, #8b5cf6)" />
          <stop offset="0.55" stopColor="#c084fc" />
          <stop offset="1" stopColor="var(--accent-2, #22d3ee)" />
        </linearGradient>
        <linearGradient id="cbBars" x1="16" y1="14" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#c7d2fe" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="21" stroke="url(#cbRing)" strokeWidth="2.2" strokeOpacity="0.85" />
      <circle cx="24" cy="24" r="16.5" stroke="url(#cbRing)" strokeWidth="1" strokeOpacity="0.4" strokeDasharray="2 4" />
      <g fill="currentColor">
        <rect x="16" y="20" width="3" height="8" rx="1.5" />
        <rect x="21" y="15" width="3" height="18" rx="1.5" />
        <rect x="26" y="18" width="3" height="12" rx="1.5" />
        <rect x="31" y="22" width="3" height="4" rx="1.5" />
      </g>
      <g fill="#e9d5ff">
        <circle cx="12" cy="12" r="1.1" />
        <circle cx="38" cy="15" r="1.4" opacity="0.9" />
        <circle cx="35" cy="36" r="1" opacity="0.75" />
        <circle cx="13" cy="33" r="0.9" opacity="0.6" />
        <circle cx="24" cy="6.5" r="1.2" opacity="0.85" />
      </g>
    </svg>
  );
}

export function Wordmark({ small = false }: { small?: boolean }) {
  return (
    <div className={`wordmark ${small ? "wordmark-sm" : ""}`}>
      <LogoMark size={small ? 26 : 34} />
      {!small && (
        <span className="wordmark-text">
          Chaos<span className="wordmark-bit">Bit</span>
        </span>
      )}
    </div>
  );
}
