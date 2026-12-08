import type { TrackOrigin } from "../types";

const KIND_LABEL: Record<TrackOrigin["kind"], string> = {
  local: "Local",
  "cross-border": "Cross-border",
  discovery: "Discovery",
};

/**
 * Flag + ISO code for a track's catalog origin. The full country, region and
 * scene live in the tooltip so the queue stays scannable.
 */
export function TrackOriginBadge({
  origin,
  showKind = false,
  className = "",
}: {
  origin?: TrackOrigin;
  showKind?: boolean;
  className?: string;
}) {
  if (!origin) return null;
  const label = `${origin.countryName} · ${origin.region} · ${KIND_LABEL[origin.kind]} · ${origin.scene}`;
  return (
    <span
      className={`origin-badge ${origin.kind} ${className}`.trim()}
      title={label}
      aria-label={label}
    >
      <span className="origin-flag" aria-hidden="true">
        {origin.flag}
      </span>
      <span className="origin-code">{origin.country}</span>
      {showKind && <span className="origin-kind">{KIND_LABEL[origin.kind]}</span>}
    </span>
  );
}
