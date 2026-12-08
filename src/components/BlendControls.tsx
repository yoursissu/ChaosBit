import { BLEND_PRESETS, blendLabel } from "../lib/mix";
import type { CrossBorderMixConfig, TrackOrigin } from "../types";
import { useGeoMix } from "../state/geoMix";

/** Ratio presets — used by the mix card and by the region sheet. */
export function BlendPresetChips({ compact = false }: { compact?: boolean }) {
  const { config, setPreset } = useGeoMix();
  return (
    <div className={`blend-presets ${compact ? "compact" : ""}`} role="group" aria-label="Blend ratio">
      {BLEND_PRESETS.map((preset) => (
        <button
          key={preset.id}
          className={`blend-chip ${config.preset === preset.id ? "active" : ""}`}
          onClick={() => setPreset(preset.id)}
          aria-pressed={config.preset === preset.id}
          title={preset.hint}
        >
          <strong>{preset.label}</strong>
          <em>{preset.short}</em>
        </button>
      ))}
    </div>
  );
}

/** Stacked bar showing the configured local / cross-border / discovery split. */
export function BlendBar({ config }: { config: CrossBorderMixConfig }) {
  const allSegments: { key: TrackOrigin["kind"]; share: number; label: string }[] = [
    { key: "local", share: config.localShare, label: "local" },
    { key: "cross-border", share: config.crossBorderShare, label: "cross-border" },
    { key: "discovery", share: config.discoveryShare, label: "discovery" },
  ];
  const segments = allSegments.filter((segment) => segment.share > 0);

  return (
    <div
      className="blend-bar"
      role="img"
      aria-label={blendLabel(config)}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          className={`blend-seg ${segment.key}`}
          style={{ width: `${Math.round(segment.share * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function BlendLegend({ config }: { config: CrossBorderMixConfig }) {
  const parts = [
    { key: "local" as const, share: config.localShare, label: "Local" },
    { key: "cross-border" as const, share: config.crossBorderShare, label: "Cross-border" },
    { key: "discovery" as const, share: config.discoveryShare, label: "Discovery" },
  ].filter((part) => part.share > 0);
  return (
    <div className="blend-legend">
      {parts.map((part) => (
        <span key={part.key} className={`legend-item ${part.key}`}>
          <i aria-hidden="true" />
          {Math.round(part.share * 100)}% {part.label}
        </span>
      ))}
    </div>
  );
}

/** Short "matched by genre, mood and tempo" line for the card. */
export function matchSummary(config: CrossBorderMixConfig): string {
  const parts = [
    config.matchGenre ? "genre" : null,
    config.matchMood ? "mood" : null,
    config.matchTempo ? "tempo" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "no matching";
}
