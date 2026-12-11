import { Music2 } from "lucide-react";
import { useApp } from "../state/store";

/**
 * Asks for the Android permission that keeps playback alive in the background.
 * Shown once, when the first song starts.
 */
export function BackgroundPrompt() {
  const {
    bgAskOpen,
    bgPermission,
    requestBackgroundPermission,
    dismissBackgroundPermission,
    openBackgroundSettings,
  } = useApp();
  if (!bgAskOpen) return null;
  const blocked = bgPermission === "denied";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bg-permission-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2200,
        background: "rgba(0,0,0,.62)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          background: "var(--surface, #14161c)",
          color: "#fff",
          borderRadius: 14,
          padding: 22,
          maxWidth: 420,
          width: "100%",
          boxShadow: "0 20px 60px rgba(0,0,0,.5)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <Music2 size={20} />
          <strong id="bg-permission-title" style={{ fontSize: 17 }}>
            {blocked ? "Background playback is blocked" : "Keep music playing in the background"}
          </strong>
        </div>
        <p style={{ margin: "0 0 16px", opacity: 0.82, fontSize: 14, lineHeight: 1.5 }}>
          {blocked
            ? "Notifications are off for ChaosBit. Turn them on in Android settings so the playback controls stay visible and Android keeps the song running when the screen is off."
            : "Allow notifications so ChaosBit can show playback controls and keep the song running when you leave the app or lock the screen."}
        </p>
        {blocked ? (
          <button className="pill-btn accent" style={{ width: "100%" }} onClick={() => void openBackgroundSettings()}>
            Open notification settings
          </button>
        ) : (
          <button className="pill-btn accent" style={{ width: "100%" }} onClick={() => void requestBackgroundPermission()}>
            Allow
          </button>
        )}
        <button className="pill-btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={dismissBackgroundPermission}>
          Not now
        </button>
      </div>
    </div>
  );
}
