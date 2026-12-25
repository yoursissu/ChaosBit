import { useEffect, useState } from "react";
import { Copy, Disc3, Heart, ListMusic, LogIn, Timer, UserRound } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { levelInfo } from "../lib/levels";
import { formatLongTime } from "../lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Last 28 days of play counts, oldest first. */
function activityCells(playLog: { at: number }[]): { at: number; plays: number }[] {
  const today = startOfDay(Date.now());
  const counts = new Map<number, number>();
  for (const e of playLog) {
    const day = startOfDay(e.at);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const cells: { at: number; plays: number }[] = [];
  for (let i = 27; i >= 0; i--) {
    const at = today - i * DAY_MS;
    cells.push({ at, plays: counts.get(at) ?? 0 });
  }
  return cells;
}

type Tab = "overview" | "account" | "prefs";

export function ProfileSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    account,
    userId,
    displayName,
    setDisplayName,
    xp,
    liked,
    playlists,
    playLog,
    listenedSeconds,
    downloads,
    currentTrack,
    toast,
    authConfigured,
    signInWithGoogle,
    signOutAccount,
    switchGoogleAccount,
  } = useApp();
  const { t, language, setLanguage } = useI18n();
  const [name, setName] = useState(displayName);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");

  useEffect(() => {
    if (open) {
      setName(displayName);
      setConfirmLogout(false);
      setTab("overview");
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
  const banner = currentTrack?.artwork || liked[0]?.artwork || playlists[0]?.cover || "";
  const cells = activityCells(playLog);
  const peak = Math.max(1, ...cells.map((c) => c.plays));
  const busyDays = cells.filter((c) => c.plays > 0).length;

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
      <div className="np-sheet-card pf-card" onClick={(e) => e.stopPropagation()}>
        <div className="np-sheet-handle" />

        <div className={`pf-banner ${banner ? "" : "no-art"}`}>
          {banner && <img src={banner} alt="" referrerPolicy="no-referrer" />}
          <span className="pf-banner-wash" aria-hidden="true" />
          <span className="pf-banner-tag">Profile</span>
          <button className="np-sheet-close pf-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="pf-identity">
          <div className="pf-avatar">
            {account?.avatar ? (
              <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
            ) : account ? (
              <span>{account.name.slice(0, 1).toUpperCase()}</span>
            ) : (
              <UserRound size={22} />
            )}
          </div>
          <div className="pf-identity-text">
            <strong className="pf-name">{displayName}</strong>
            <span className="pf-level-badge">
              {info.max ? "MAX" : `Lv ${info.level}`} · {info.title}
            </span>
          </div>
        </div>

        <div className="pf-tabs" role="tablist" aria-label="Profile sections">
          {([
            ["overview", "Overview"],
            ["account", t("profile.account")],
            ["prefs", t("common.language")],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={`pf-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pf-body">
          {tab === "overview" && (
            <>
              <div className="pf-xp">
                <div className="pf-xp-head">
                  <span className="pf-xp-title">Level {info.level} — {info.title}</span>
                  <span className="pf-xp-count">{xp} XP</span>
                </div>
                <div className="pd-bar">
                  <div className="pd-bar-fill" style={{ width: `${info.ratio * 100}%` }} />
                </div>
                <div className="pd-xp-sub">
                  {info.max ? "MAX — 5400+ XP" : `${xp} / ${info.next} XP · ${info.remaining} XP to Level ${info.level + 1}`}
                </div>
              </div>

              <div className="pf-stats">
                <div className="pf-stat">
                  <Heart size={15} />
                  <strong>{liked.length}</strong>
                  <span>Liked songs</span>
                </div>
                <div className="pf-stat">
                  <ListMusic size={15} />
                  <strong>{playlists.length}</strong>
                  <span>Playlists</span>
                </div>
                <div className="pf-stat">
                  <Timer size={15} />
                  <strong>{formatLongTime(listenedSeconds)}</strong>
                  <span>Time listened</span>
                </div>
                <div className="pf-stat">
                  <Disc3 size={15} />
                  <strong>{playLog.length}</strong>
                  <span>Tracks started</span>
                </div>
              </div>

              <div className="pf-activity">
                <div className="pf-activity-head">
                  <span className="pf-activity-title">Listening activity</span>
                  <span className="pf-activity-note">Last 28 days · {busyDays} active</span>
                </div>
                <div className="pf-grid" role="img" aria-label={`Listening activity for the last 28 days: ${busyDays} active days`}>
                  {cells.map((cell) => {
                    const step = cell.plays === 0 ? 0 : Math.min(3, Math.ceil((cell.plays / peak) * 3));
                    return (
                      <span
                        key={cell.at}
                        className={`pf-cell l${step}`}
                        title={`${new Date(cell.at).toLocaleDateString()} — ${cell.plays} play${cell.plays === 1 ? "" : "s"}`}
                      />
                    );
                  })}
                </div>
                <div className="pf-legend">
                  <span>Less</span>
                  <span className="pf-cell l0" />
                  <span className="pf-cell l1" />
                  <span className="pf-cell l2" />
                  <span className="pf-cell l3" />
                  <span>More</span>
                </div>
              </div>

              <div className="pf-foot-row">
                <span className="pf-meta">{Object.keys(downloads).length} offline tracks</span>
                <button className="pill-btn" onClick={copyId} type="button">
                  <Copy size={13} /> {userId}
                </button>
              </div>
            </>
          )}

          {tab === "account" && (
            <>
              <div className="pf-field">
                <label className="ps-field-label" htmlFor="pf-name">{t("profile.displayName")}</label>
                <div className="pf-field-row">
                  <input
                    id="pf-name"
                    className="sync-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!!account}
                  />
                  {!account && (
                    <button className="pill-btn accent" onClick={saveName} type="button">
                      {t("common.save")}
                    </button>
                  )}
                </div>
                {account && <em className="pf-meta">{account.email}</em>}
              </div>

              <div className="pf-field">
                <span className="ps-field-label">{t("profile.userId")}</span>
                <div className="pf-field-row">
                  <code className="sync-code">{userId}</code>
                  <button className="pill-btn" onClick={copyId} type="button">
                    <Copy size={13} /> {t("dropdown.copy")}
                  </button>
                </div>
              </div>

              <div className="pf-field">
                <span className="ps-field-label">{t("profile.account")}</span>
                {account ? (
                  <>
                    <div className="account-chip">
                      {account.avatar ? (
                        <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="account-fallback">{account.name.slice(0, 1).toUpperCase()}</span>
                      )}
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
                  </>
                ) : (
                  <button className="pill-btn accent" onClick={logIn} disabled={!authConfigured} type="button">
                    <LogIn size={14} /> {t("common.logIn")}
                  </button>
                )}
              </div>
            </>
          )}

          {tab === "prefs" && (
            <>
              <div className="pf-field">
                <span className="ps-field-label">{t("common.language")}</span>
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
              <div className="pf-field">
                <span className="ps-field-label">{t("profile.levelXp")}</span>
                <div className="pf-field-row">
                  <span className="pf-meta">{xp} XP</span>
                  <span className="pf-meta">{info.max ? "MAX" : `${info.remaining} XP to Level ${info.level + 1}`}</span>
                </div>
              </div>
            </>
          )}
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
