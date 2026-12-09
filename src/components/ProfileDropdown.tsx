import { useEffect, useRef } from "react";
import { ChevronRight, Copy, Info, LogIn, Settings as SettingsIcon, UserRound } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { levelInfo } from "../lib/levels";

export function ProfileDropdown({
  open,
  onClose,
  onProfileSettings,
}: {
  open: boolean;
  onClose: () => void;
  onProfileSettings: () => void;
}) {
  const { account, userId, displayName, xp, toast, signInWithGoogle, authConfigured, navigate } = useApp();
  const { t, language, setLanguage } = useI18n();
  const boxRef = useRef<HTMLDivElement>(null);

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