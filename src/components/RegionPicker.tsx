import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Globe2, Radio, RefreshCw, Search, X } from "lucide-react";
import { GLOBAL_REGION, REGION_PROFILES, regionByCode } from "../lib/regions";
import { geoSourceLabel } from "../lib/geo";
import { useGeoMix } from "../state/geoMix";
import { BlendPresetChips } from "./BlendControls";

/** Compact region selector for the Home header. */
export function RegionPill() {
  const { region, regionSource, detectionStatus } = useGeoMix();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className="region-pill"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Home region: ${region.name}. Open region and discovery settings`}
      >
        <span className="region-pill-flag" aria-hidden="true">
          {region.flag}
        </span>
        <span className="region-pill-text">
          <strong>{region.name}</strong>
          <em>
            {regionSource === "network"
              ? "Auto-detected"
              : regionSource === "manual"
                ? "Saved region"
                : "Global catalog"}
          </em>
        </span>
        <span
          className={`region-pill-dot ${regionSource} ${
            detectionStatus === "loading" ? "loading" : ""
          }`}
          aria-hidden="true"
        />
        <ChevronDown size={15} />
      </button>
      {open && <RegionSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function RegionSheet({ onClose }: { onClose: () => void }) {
  const {
    region,
    regionSource,
    autoDetect,
    setAutoDetect,
    detectedCountry,
    detectionSource,
    detectionStatus,
    detectionError,
    detectionOffline,
    refreshDetection,
    setRegion,
  } = useGeoMix();
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const detected = regionByCode(detectedCountry);
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = [GLOBAL_REGION, ...REGION_PROFILES];
    if (!needle) return all;
    return all.filter((profile) =>
      [profile.name, profile.code, profile.region, ...profile.scenes, ...profile.genres]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [query]);

  return createPortal(
    <div className="region-overlay" onClick={onClose} role="presentation">
      <div
        className="region-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Region and discovery settings"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="region-sheet-head">
          <div>
            <span className="eyebrow">
              <Globe2 size={13} /> Region &amp; discovery
            </span>
            <h2>Where ChaosBit listens from</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close region settings">
            <X size={18} />
          </button>
        </header>

        <div className="region-status">
          <div className="region-status-row">
            <span className="region-status-label">
              <strong>Detected country</strong>
              <em>
                {!autoDetect
                  ? "Auto-detect is off — no country is requested"
                  : detectionStatus === "loading"
                    ? "Checking your network…"
                    : detected
                      ? `${detected.flag} ${detected.name}`
                      : detectionError ?? "No country reported by this network"}
              </em>
            </span>
            {autoDetect && (
              <button
                className="icon-btn"
                onClick={refreshDetection}
                aria-label="Detect country again"
                title="Detect again"
                disabled={detectionStatus === "loading"}
              >
                <RefreshCw size={15} className={detectionStatus === "loading" ? "spin" : ""} />
              </button>
            )}
          </div>
          {autoDetect && (
            <p className="region-source">
              {geoSourceLabel(
                detectedCountry && detectionSource
                  ? { country: detectedCountry, source: detectionSource, detectedAt: null, expiresAt: null }
                  : null
              )}
              {detectionOffline ? " · offline" : ""}
            </p>
          )}

          <label className="setting-row region-toggle">
            <span className="setting-text">
              <strong>Auto-detect country from network</strong>
              <em>Re-checks when your connection changes, cached for six hours.</em>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoDetect}
              aria-label="Auto-detect country from network"
              className={`switch ${autoDetect ? "on" : ""}`}
              onClick={() => setAutoDetect(!autoDetect)}
            >
              <span />
            </button>
          </label>

          <p className="region-privacy">
            <Radio size={13} />
            The lookup runs on the server and returns only a two-letter country code. ChaosBit never receives or
            stores your IP address, and the code stays on this device.
          </p>
        </div>

        <div className="region-effective">
          <span className="region-status-label">
            <strong>Home region</strong>
            <em>
              {region.flag} {region.name}
              {regionSource === "manual"
                ? " · saved by you"
                : regionSource === "network"
                  ? " · from your network"
                  : " · fallback"}
            </em>
          </span>
          {autoDetect && detected && detected.code !== region.code && (
            <span className="region-effective-hint">
              Network says {detected.flag} {detected.code}
            </span>
          )}
          {!autoDetect && detected && detected.code !== region.code && (
            <button className="pill-btn ghost" onClick={() => setAutoDetect(true)}>
              Use {detected.flag} {detected.code}
            </button>
          )}
        </div>

        <div className="region-blend">
          <span className="region-section-label">Blend ratio</span>
          <BlendPresetChips compact />
        </div>

        <div className="region-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search countries, scenes or genres"
            aria-label="Search regions"
          />
          {query && (
            <button className="icon-btn" onClick={() => setQuery("")} aria-label="Clear region search">
              <X size={14} />
            </button>
          )}
        </div>

        <div className="region-list" role="listbox" aria-label="Available regions">
          {list.map((profile) => {
            const active = profile.code === region.code;
            return (
              <button
                key={profile.code}
                role="option"
                aria-selected={active}
                className={`region-option ${active ? "active" : ""}`}
                onClick={() => {
                  setRegion(profile.code);
                  onClose();
                }}
              >
                <span className="region-option-flag" aria-hidden="true">
                  {profile.flag}
                </span>
                <span className="region-option-text">
                  <strong>{profile.name}</strong>
                  <em>
                    {profile.region} · {profile.scenes.slice(0, 2).join(", ")}
                  </em>
                </span>
                <span className="region-option-code">{profile.code}</span>
                {active && <Check size={15} className="region-option-check" />}
              </button>
            );
          })}
          {list.length === 0 && <p className="side-hint">No region matches “{query}”.</p>}
        </div>
      </div>
    </div>,
    document.body
  );
}
