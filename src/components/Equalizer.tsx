import { Power, RotateCcw, X } from "lucide-react";
import { useApp } from "../state/store";
import { EQ_BANDS, EQ_PRESETS } from "../lib/eqPresets";

export function Equalizer() {
  const { eqOpen, setEqOpen, settings, updateSettings } = useApp();
  if (!eqOpen) return null;

  const gains = settings.eqGains;
  const setBand = (i: number, value: number) => {
    const next = [...gains];
    next[i] = value;
    updateSettings({ eqGains: next, eqPreset: "Custom" });
  };

  const label = (freq: number) => (freq >= 1000 ? `${freq / 1000}k` : `${freq}`);

  return (
    <div className="modal-overlay" onClick={() => setEqOpen(false)}>
      <div className="eq-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <div>
            <h3>Equalizer</h3>
            <p>Ten bands of ±12 dB, applied live through the Web Audio graph.</p>
          </div>
          <div className="modal-head-actions">
            <button
              className={`toggle ${settings.eqEnabled ? "on" : ""}`}
              onClick={() => updateSettings({ eqEnabled: !settings.eqEnabled })}
              aria-pressed={settings.eqEnabled}
            >
              <Power size={14} /> {settings.eqEnabled ? "On" : "Off"}
            </button>
            <button
              className="icon-btn"
              onClick={() => updateSettings({ eqGains: new Array(10).fill(0), eqPreset: "Flat" })}
              title="Reset bands"
              aria-label="Reset"
            >
              <RotateCcw size={16} />
            </button>
            <button className="icon-btn" onClick={() => setEqOpen(false)} aria-label="Close equalizer">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="eq-presets">
          {EQ_PRESETS.map((p) => (
            <button
              key={p.name}
              className={settings.eqPreset === p.name ? "active" : ""}
              onClick={() => updateSettings({ eqGains: p.gains, eqPreset: p.name, eqEnabled: true })}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className={`eq-bands ${settings.eqEnabled ? "" : "disabled"}`}>
          {EQ_BANDS.map((freq, i) => (
            <div className="eq-band" key={freq}>
              <span className="eq-val">{gains[i] > 0 ? `+${gains[i]}` : gains[i]}</span>
              <input
                className="range eq-slider"
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={gains[i]}
                onChange={(e) => setBand(i, parseFloat(e.target.value))}
                aria-label={`${label(freq)} Hz`}
              />
              <span className="eq-freq">{label(freq)}</span>
            </div>
          ))}
        </div>

        <footer className="modal-foot">
          <span className="badge ghost">Preset: {settings.eqPreset}</span>
          <span className="badge ghost">{settings.eqEnabled ? "Active" : "Bypassed"}</span>
        </footer>
      </div>
    </div>
  );
}
