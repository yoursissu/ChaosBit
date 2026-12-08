import { AlertTriangle, Globe2, Play, RefreshCw, Sparkles } from "lucide-react";
import { useGeoMix } from "../state/geoMix";
import { BlendBar, BlendLegend, BlendPresetChips, matchSummary } from "./BlendControls";
import { blendLabel } from "../lib/mix";

/**
 * The Home shelf for the active cross-border blend: what the mix contains,
 * which countries it draws from, the ratio presets, and play / rebuild.
 */
export function CrossBorderMixCard() {
  const { region, regionSource, partners, config, mix, retryMix, playMix, detectionOffline } = useGeoMix();

  const result = mix.result;
  const counts = result?.counts;
  const loading = mix.status === "loading" || mix.status === "idle";
  const total = result?.items.length ?? 0;

  const byCountry = new Map<string, { flag: string; count: number; name: string }>();
  for (const item of result?.items ?? []) {
    const entry = byCountry.get(item.origin.country) ?? {
      flag: item.origin.flag,
      count: 0,
      name: item.origin.countryName,
    };
    entry.count += 1;
    byCountry.set(item.origin.country, entry);
  }

  return (
    <section className={`crossmix ${loading ? "is-loading" : ""}`} aria-label="Cross-border mix">
      <div className="crossmix-glow" aria-hidden="true" />

      <header className="crossmix-head">
        <span className="eyebrow">
          <Globe2 size={13} /> Cross-border mix
        </span>
        <h2>
          {region.flag} {region.name}
          {partners.length > 0 && (
            <>
              <span className="crossmix-x"> × </span>
              {partners.map((partner) => partner.flag).join(" ")}
            </>
          )}
        </h2>
        <p>
          {regionSource === "network"
            ? "Auto-detected from your network"
            : regionSource === "manual"
              ? "Your saved home region"
              : "No region detected — using the global catalog"}
          {" · "}
          {blendLabel(config)}
          {" · "}
          matched by {matchSummary(config)}
        </p>
      </header>

      <div className="crossmix-main">
        <div className="crossmix-ratio">
          <BlendBar config={config} />
          <BlendLegend config={config} />
        </div>

        {loading ? (
          <div className="crossmix-skeleton" aria-hidden="true">
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
            <span className="skeleton skeleton-line" />
          </div>
        ) : mix.status === "error" ? (
          <div className="crossmix-state error">
            <AlertTriangle size={16} />
            <span>{mix.error ?? "The mix could not be built."}</span>
            <button className="pill-btn ghost" onClick={retryMix}>
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        ) : mix.status === "empty" ? (
          <div className="crossmix-state">
            <span>{mix.error ?? "This region has no playable coverage right now."}</span>
            <button className="pill-btn ghost" onClick={retryMix}>
              <RefreshCw size={13} /> Try again
            </button>
          </div>
        ) : (
          <div className="crossmix-countries">
            {[...byCountry.entries()].map(([code, entry]) => (
              <span className={`country-chip ${code === region.code ? "home" : ""}`} key={code} title={entry.name}>
                <span aria-hidden="true">{entry.flag}</span> {code}
                <em>{entry.count}</em>
              </span>
            ))}
            {detectionOffline && <span className="badge ghost">Offline — cached catalogs</span>}
          </div>
        )}
      </div>

      <div className="crossmix-controls">
        <BlendPresetChips />
        <div className="crossmix-actions">
          <button className="pill-btn accent" onClick={playMix} disabled={!total}>
            <Play size={14} fill="currentColor" /> Play mix
            {total > 0 && <em>{total} tracks</em>}
          </button>
          <button
            className="icon-btn"
            onClick={retryMix}
            aria-label="Rebuild cross-border mix"
            title="Rebuild mix"
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>
        </div>
      </div>

      {result && (result.widened || result.notes.length > 0) && mix.status === "ready" && (
        <footer className="crossmix-notes">
          <Sparkles size={12} />
          <span>{result.notes[0] ?? `Blend widened to keep the queue at ${counts?.local ?? 0}+ tracks.`}</span>
        </footer>
      )}
    </section>
  );
}
