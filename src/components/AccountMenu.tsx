import { useEffect, useState } from "react";
import {
  Activity,
  ChevronRight,
  CloudDownload,
  FolderOpen,
  Headphones,
  Heart,
  LogIn,
  LogOut,
  Moon,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { useApp } from "../state/store";
import type { Quality } from "../types";

const TIER_LABEL: Record<Quality, string> = { high: "High", balanced: "Medium", saver: "Low" };

export function AccountMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    liked,
    localTracks,
    history,
    navigate,
    settings,
    updateSettings,
    setEqOpen,
    account,
    authConfigured,
    signInWithGoogle,
    signOutAccount,
    switchGoogleAccount,
    toast,
    audioTier,
    room,
  } = useApp();
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!open) setConfirmLogout(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const go = (action: () => void) => {
    action();
    onClose();
  };

  const switchAccount = () => {
    onClose();
    void switchGoogleAccount();
  };

  const confirmSignOut = () => {
    setConfirmLogout(false);
    onClose();
    void signOutAccount();
  };

  /** The Log In tile: starts the normal Google flow, nothing else. */
  const logIn = () => {
    onClose();
    if (authConfigured) void signInWithGoogle();
    else toast("Google sign-in is not configured in this build");
  };

  return (
    <div className="account-menu" role="menu" aria-label="ChaosBit menu">
      <div className="quick-grid">
        <button className="quick-tile liked" role="menuitem" onClick={() => go(() => navigate({ type: "liked" }))}>
          <span className="qt-ico">
            <Heart size={20} />
          </span>
          <span className="qt-text">
            <strong>Liked Songs</strong>
            <em>{liked.length} tracks</em>
          </span>
          <ChevronRight size={16} className="qt-chev" />
        </button>
        <button className="quick-tile roomdao" role="menuitem" onClick={() => go(() => navigate({ type: "room" }))}>
          <span className="qt-ico">
            <Users size={20} />
          </span>
          <span className="qt-text">
            <strong>Room Dao</strong>
            <em>{room.mode === "hosting" ? `Hosting · ${room.code}` : room.mode === "joined" ? `In room ${room.code} · with ${room.hostName}` : "No room"}</em>
          </span>
          <ChevronRight size={16} className="qt-chev" />
        </button>
        <button
          className="quick-tile local"
          role="menuitem"
          onClick={() => go(() => navigate({ type: "library", query: "local" }))}
        >
          <span className="qt-ico">
            <FolderOpen size={20} />
          </span>
          <span className="qt-text">
            <strong>Local files</strong>
            <em>{localTracks.length} imported</em>
          </span>
          <ChevronRight size={16} className="qt-chev" />
        </button>
        <button className="quick-tile stats" role="menuitem" onClick={() => go(() => navigate({ type: "stats" }))}>
          <span className="qt-ico">
            <Activity size={20} />
          </span>
          <span className="qt-text">
            <strong>Your stats</strong>
            <em>{history.length} recent plays</em>
          </span>
          <ChevronRight size={16} className="qt-chev" />
        </button>
      </div>

      <div className="menu-divider" />

      <div className="menu-actions">
        {account && (
          <button className="menu-action" role="menuitem" onClick={switchAccount}>
            <UserRound size={20} />
            <span>Switch Account</span>
          </button>
        )}
        <button className="menu-action" role="menuitem" onClick={() => go(() => navigate({ type: "settings" }))}>
          <SettingsIcon size={20} />
          <span>App Settings</span>
        </button>
        <button className="menu-action" role="menuitem" onClick={() => go(() => navigate({ type: "downloads" }))}>
          <CloudDownload size={20} />
          <span>Offline</span>
        </button>
        <button className="menu-action" role="menuitem" onClick={() => go(() => navigate({ type: "settings" }))}>
          <Headphones size={20} />
          <span>Audio Quality</span>
          <em>{TIER_LABEL[audioTier]}</em>
        </button>
        <button className="menu-action" role="menuitem" onClick={() => go(() => setEqOpen(true))}>
          <SlidersHorizontal size={20} />
          <span>Equalizer</span>
        </button>
        <button className="menu-action" role="menuitem" onClick={() => go(() => navigate({ type: "settings" }))}>
          <Moon size={20} />
          <span>Sleep Timer</span>
        </button>
        <button className="menu-action" role="menuitem" onClick={() => go(() => navigate({ type: "stats" }))}>
          <Activity size={20} />
          <span>Your stats</span>
        </button>
        <button
          className="menu-action"
          role="menuitem"
          onClick={() => go(() => toast("ChaosBit 1.0.0 — account menu, liquid-glass nav, SF Pro type"))}
        >
          <Sparkles size={20} />
          <span>What&apos;s New</span>
        </button>
        {account ? (
          <button className="menu-action logout" role="menuitem" onClick={() => setConfirmLogout(true)}>
            <LogOut size={20} />
            <span>Log Out</span>
          </button>
        ) : (
          <button className="menu-action" role="menuitem" onClick={logIn}>
            <LogIn size={20} />
            <span>Log In</span>
          </button>
        )}
      </div>

      <div className="menu-divider" />

      <div className="menu-row">
        <span className="menu-row-label">
          <strong>Theme</strong>
          <em>System follows this device</em>
        </span>
        <div className="segmented menu-seg">
          {(["system", "light", "dark"] as const).map((mode) => (
            <button
              key={mode}
              className={settings.theme === mode ? "active" : ""}
              onClick={() => updateSettings({ theme: mode })}
            >
              {mode === "system" ? "System" : mode === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </div>

      <div className="menu-divider" />

      <div className="menu-section">
        <span className="menu-section-label">Google Account</span>
        {account ? (
          <div className="account-chip menu-account">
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
        ) : (
          <p className="menu-account-empty">Not signed in</p>
        )}
      </div>

      {confirmLogout && account && (
        <div className="menu-confirm-scrim" onClick={() => setConfirmLogout(false)}>
          <div
            className="menu-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="logout-question"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="logout-question">Log out of {account.name}?</p>
            <div className="menu-confirm-actions">
              <button className="menu-confirm-cancel" onClick={() => setConfirmLogout(false)}>Cancel</button>
              <button className="menu-confirm-ok" onClick={confirmSignOut}>Log out</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
