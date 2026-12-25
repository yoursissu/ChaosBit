import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Copy, Info, LogIn, Palette, Settings as SettingsIcon, UserRound } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { levelInfo } from "../lib/levels";
import { APP_THEMES, appThemeFor } from "../lib/themes";

export function ProfileDropdown({
  open,
  onClose,
  onProfileSettings,
}: {
  open: boolean;
  onClose: () => void;
  onProfileSettings: () => void;
}) {
  const { account, userId, displayName, xp, toast, signInWithGoogle, authConfigured, navigate, settings, updateSettings } = useApp();
  const { t, language, setLanguage } = useI18n();
  const boxRef = useRef<HTMLDivElement>(null);
  const [themeOpen, setThemeOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const info = levelInfo(xp);
  const appTheme = appThemeFor(settings.skin);
  const copyId = () => {
    void navigator.clipboard?.writeText(userId).then(
      () => toast(t("dropdown.userIdCopied")),
      () => toast("Could not copy")
    );
  };

  const logIn = () => {
    onClose();
    if (authConfigured) void signInWithGoogle();
    else toast("Google sign-in is not configured in this build");
  };

  const openSettings = () => {
    onClose();
    onProfileSettings();
  };

  const openAbout = () => {
    onClose();
    navigate({ type: "about" });
  };

  const langs: { code: "en" | "bn" | "hi"; label: string }[] = [
    { code: "en", label: "English" },
    { code: "bn", label: "বাংলা" },
    { code: "hi", label: "हिन्दी" },
  ];

  return (
    <div ref={boxRef} className="profile-dropdown" role="menu" aria-label="Profile">
      <div className="pd-user-row">
        <div className="pd-avatar">
          {account?.avatar ? (
            <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
          ) : account ? (
            <span>{account.name.slice(0, 1).toUpperCase()}</span>
          ) : (
            <UserRound size={18} />
          )}
        </div>
        <div className="pd-user-text">
          <strong className="pd-name">{displayName}</strong>
          <div className="pd-id-row">
            <span className="pd-id">{userId}</span>
            <button className="pd-copy" onClick={copyId} aria-label="Copy user ID" type="button">
              <Copy size={13} />
            </button>
          </div>
        </div>
        <span className="pd-level-badge">
          {info.max ? "MAX" : `Lv ${info.level}`}
        </span>
      </div>

      <div className="pd-xp">
        <div className="pd-xp-line">
          {info.max
            ? `${t("levels.level")} ${info.level} — ${info.title}`
            : `${t("levels.level")} ${info.level} — ${info.title}`}
        </div>
        <div className="pd-bar">
          <div className="pd-bar-fill" style={{ width: `${info.ratio * 100}%` }} />
        </div>
        <div className="pd-xp-sub">
          {info.max
            ? `MAX — 5400+ XP`
            : `${xp} / ${info.next} XP · ${info.remaining} XP to Level ${info.level + 1}`}
        </div>
      </div>

      <div className="menu-divider" />

      <button className="pd-row" onClick={openSettings} type="button">
        <SettingsIcon size={18} />
        <span>{t("common.profileSettings")}</span>
        <ChevronRight size={16} className="pd-chev" />
      </button>

      <button className="pd-row" onClick={openAbout} type="button">
        <Info size={18} />
        <span>{t("about.title")}</span>
        <ChevronRight size={16} className="pd-chev" />
      </button>

      <button
        className="pd-row pd-theme-toggle"
        onClick={() => setThemeOpen((v) => !v)}
        aria-expanded={themeOpen}
        type="button"
      >
        <Palette size={18} />
        <span>App theme</span>
        <em className="pd-theme-current">{appTheme.name}</em>
        <ChevronDown size={16} className={`pd-chev pd-theme-chev ${themeOpen ? "open" : ""}`} />
      </button>

      {themeOpen && (
        <div className="pd-themes pd-themes-app" role="group" aria-label="App theme">
          {APP_THEMES.map((item) => {
            const active = appTheme.id === item.id;
            return (
              <button
                key={item.id}
                className={`pd-theme ${active ? "active" : ""}`}
                onClick={() => updateSettings({ skin: item.id })}
                aria-pressed={active}
                type="button"
                title={item.note}
              >
                <span
                  className="pd-theme-shot"
                  aria-hidden="true"
                  style={{ background: item.swatch.bg, borderColor: "rgba(255,255,255,0.08)" }}
                >
                  <span className="pd-shot-side" style={{ background: item.swatch.card }} />
                  <span className="pd-shot-body">
                    <span
                      className="pd-shot-art"
                      style={{ background: item.swatch.accent, borderRadius: item.swatch.radius }}
                    />
                    <span className="pd-shot-line" style={{ background: item.swatch.text, opacity: 0.45 }} />
                    <span className="pd-shot-line short" style={{ background: item.swatch.text, opacity: 0.25 }} />
                  </span>
                  {active && <span className="pd-theme-check">✓</span>}
                </span>
                <span className="pd-theme-name">{item.name}</span>
                <span className="pd-theme-note">{item.note}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="menu-divider" />

      <div className="pd-section">
        <span className="pd-section-label">{t("common.language")}</span>
        {langs.map((l) => (
          <button
            key={l.code}
            className={`pd-lang ${language === l.code ? "active" : ""}`}
            onClick={() => setLanguage(l.code)}
            type="button"
          >
            <span>{l.label}</span>
            {language === l.code && <span className="pd-check">✓</span>}
          </button>
        ))}
      </div>

      <div className="menu-divider" />

      {!account && (
        <button className="pd-row" onClick={logIn} type="button">
          <LogIn size={18} />
          <span>{t("common.logIn")}</span>
        </button>
      )}
    </div>
  );
}