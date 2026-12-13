import { useState } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { APP_THEMES, appThemeFor, type AppTheme } from "../lib/themes";
import { useApp } from "../state/store";

function MiniShot({ theme }: { theme: AppTheme }) {
  const { bg, card, accent, text, radius } = theme.swatch;
  return (
    <span className="theme-skin-shot" style={{ background: bg }} aria-hidden="true">
      <span className="theme-skin-side" style={{ background: card }} />
      <span className="theme-skin-pane">
        <span className="theme-skin-art" style={{ background: accent, borderRadius: radius }} />
        <span className="theme-skin-line" style={{ background: text, opacity: 0.85, borderRadius: radius }} />
        <span className="theme-skin-line short" style={{ background: text, opacity: 0.45, borderRadius: radius }} />
      </span>
    </span>
  );
}

export function ThemeSection() {
  const { settings, updateSettings } = useApp();
  const [open, setOpen] = useState(false);
  const current = appThemeFor(settings.skin);

  const choose = (theme: AppTheme) => {
    updateSettings({ skin: theme.id });
  };

  return (
    <section className="settings-card theme-skin-card">
      <h2>
        <Palette size={16} /> Theme
      </h2>

      <button
        className="theme-skin-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        type="button"
      >
        <MiniShot theme={current} />
        <span className="setting-text">
          <strong>{current.name}</strong>
          <em>{open ? "Pick an app theme" : current.note}</em>
        </span>
        <ChevronDown size={16} className={`theme-skin-chev ${open ? "open" : ""}`} />
      </button>

      {open && (
        <div className="theme-skin-grid" role="radiogroup" aria-label="App theme">
          {APP_THEMES.map((theme) => {
            const active = theme.id === current.id;
            return (
              <button
                key={theme.id}
                className={`theme-skin ${active ? "active" : ""}`}
                role="radio"
                aria-checked={active}
                onClick={() => choose(theme)}
                type="button"
              >
                <span className="theme-skin-box">
                  <MiniShot theme={theme} />
                  {active && (
                    <span className="theme-skin-check">
                      <Check size={11} />
                    </span>
                  )}
                </span>
                <span className="theme-skin-name">{theme.name}</span>
                <span className="theme-skin-note">{theme.note}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
