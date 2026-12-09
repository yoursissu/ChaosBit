import { useEffect, useState } from "react";
import { Copy, LogIn, UserRound } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { levelInfo } from "../lib/levels";

export function ProfileSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    account,
    userId,
    displayName,
    setDisplayName,
    xp,
    toast,
    authConfigured,
    signInWithGoogle,
    signOutAccount,
    switchGoogleAccount,
  } = useApp();
  const { t, language, setLanguage } = useI18n();
  const [name, setName] = useState(displayName);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (open) {
      setName(displayName);
      setConfirmLogout(false);
    }
  }, [open, displayName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const info = levelInfo(xp);

  const saveName = () => {
    const ok = setDisplayName(name);
    if (ok) setName(name.trim());
  };

  const doLogout = () => {
    setConfirmLogout(false);
    onClose();
    void signOutAccount();
  };

  const langs: { code: "en" | "bn" | "hi"; label: string }[] = [
    { code: "en", label: "English" },
    { code: "bn", label: "বাংলা" },
    { code: "hi", label: "हिन्दी" },
  ];

  const copyId = () => {
    void navigator.clipboard?.writeText(userId).then(
      () => toast(t("dropdown.userIdCopied")),
      () => toast("Could not copy")
    );
  };

  const logIn = () => {
    if (authConfigured) void signInWithGoogle();
    else toast("Google sign-in is not configured in this build");
  };

  return (
    <div className="np-sheet" onClick={onClose}>
      <div className="np-sheet-card" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "85vh" }}>
        <div className="np-sheet-handle" />
        <div className="np-sheet-head">
          <h3 className="np-sheet-title">{t("common.profileSettings")}</h3>
          <button className="np-sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="np-sheet-body">
          <div className="pd-user-row" style={{ padding: 0 }}>
            <div className="pd-avatar">
              {account?.avatar ? (
                <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
              ) : account ? (
                <span>{account.name.slice(0, 1).toUpperCase()}</span>
              ) : (
                <UserRound size={18} />
              )}
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              <label className="ps-field-label">{t("profile.displayName")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="sync-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!!account}
                  aria-label={t("profile.displayName")}
                />
                {!account && (
                  <button className="pill-btn accent" onClick={saveName} type="button">
                    {t("common.save")}
                  </button>
                )}
              </div>
              {account && <em style={{ fontSize: 11, color: "#9CA3AF" }}>{account.email}</em>}
            </div>
          </div>

          <div className="ps-row">
            <span className="ps-label">{t("profile.userId")}</span>
            <div className="ps-id-row">
              <code className="sync-code">{userId}</code>
              <button className="pill-btn" onClick={copyId} type="button">
                <Copy size={14} /> {t("dropdown.copy")}
              </button>
            </div>
          </div>

          <div className="ps-row">
            <span className="ps-label">{t("profile.levelXp")}</span>
            <div className="pd-xp" style={{ padding: 0 }}>
              <div className="pd-xp-line">{t("levels.level")} {info.level} — {info.title}</div>
              <div className="pd-bar">
                <div className="pd-bar-fill" style={{ width: `${info.ratio * 100}%` }} />
              </div>
              <div className="pd-xp-sub">
                {info.max ? "MAX — 5400+ XP" : `${xp} / ${info.next} XP · ${info.remaining} XP to Level ${info.level + 1}`}
              </div>
            </div>
          </div>

          <div className="ps-row">
            <span className="ps-label">{t("common.language")}</span>
            <div className="ps-lang-row">
              {langs.map((l) => (
                <button
                  key={l.code}
                  className={`chip ${language === l.code ? "active" : ""}`}
                  onClick={() => setLanguage(l.code)}
                  type="button"
                >
                  {l.label} {language === l.code ? "✓" : ""}
                </button>
              ))}
            </div>
          </div>

          <div className="ps-row">
            <span className="ps-label">{t("profile.account")}</span>
            {account ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="account-chip">
                  {account.avatar ? <img src={account.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="account-fallback">{account.name.slice(0, 1).toUpperCase()}</span>}
                  <span className="setting-text">
                    <strong>{account.name}</strong>
                    <em>{account.email}</em>
                  </span>
                </div>
                <div className="row-actions">
                  <button className="pill-btn" onClick={() => { onClose(); void switchGoogleAccount(); }} type="button">
                    {t("profile.switchAccount")}
                  </button>
                  <button className="pill-btn danger" onClick={() => setConfirmLogout(true)} type="button">
                    {t("common.logOut")}
                  </button>
                </div>
              </div>
            ) : (
              <button className="pill-btn accent" onClick={logIn} disabled={!authConfigured} type="button">
                <LogIn size={14} /> {t("common.logIn")}
              </button>
            )}
          </div>
        </div>

        {confirmLogout && (
          <div className="menu-confirm-scrim" onClick={() => setConfirmLogout(false)}>
            <div className="menu-confirm" onClick={(e) => e.stopPropagation()}>
              <p>{t("profile.logOutConfirm")} {account?.name}?</p>
              <div className="menu-confirm-actions">
                <button className="menu-confirm-cancel" onClick={() => setConfirmLogout(false)}>{t("common.cancel")}</button>
                <button className="menu-confirm-ok" onClick={doLogout}>{t("common.logOut")}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}