import { useEffect, useState } from "react";
import { Play, Search, Star, Globe, Bell, LogIn } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { searchTracks } from "../lib/api";
import { artistKey, splitArtists } from "../lib/artists";
import { signInWithGoogle } from "../lib/auth";
import { bgIsNative, bgRequestNotificationsPermission } from "../lib/backgroundAudio";

interface Props {
  onComplete: () => void;
}

export function Onboarding({ onComplete }: Props) {
  const { t, language, setLanguage } = useI18n();
  const { toggleFollow, isFollowing } = useApp();
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ key: string; name: string; artwork?: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const [notifAsked, setNotifAsked] = useState(() => {
    try { return localStorage.getItem("chaosbit:onboarding:notif-asked") === "1"; } catch { return false; }
  });

  const finish = () => {
    try { localStorage.setItem("chaosbit:onboarded:v1", "1"); } catch { /* ignore */ }
    onComplete();
  };

  const askNotifications = async () => {
    if (notifAsked) return;
    try { localStorage.setItem("chaosbit:onboarding:notif-asked", "1"); } catch { /* ignore */ }
    setNotifAsked(true);
    // On Android the system permission is the one that keeps playback alive,
    // so ask for it instead of the browser Notification API (which the WebView
    // does not map to an app permission).
    if (bgIsNative()) {
      await bgRequestNotificationsPermission();
      return;
    }
    if ("Notification" in window && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch { /* ignore */ }
    }
  };

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const tracks = await searchTracks(query.trim(), 12);
        if (cancelled) return;
        const seen = new Set<string>();
        const artists: { key: string; name: string; artwork?: string }[] = [];
        for (const tr of tracks) {
          for (const name of splitArtists(tr.artist)) {
            const key = artistKey(name);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            artists.push({ key, name, artwork: tr.artwork });
            if (artists.length >= 6) break;
          }
          if (artists.length >= 6) break;
        }
        setResults(artists);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  return (
    <div
      className="onboarding-overlay"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2000,
        background: "#0B0B10",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        padding: 24,
        overflow: "auto",
      }}
    >
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button className="pill-btn ghost" onClick={finish}>{t("onboarding.skip")}</button>
      </div>

      {step === 0 && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 16, maxWidth: 480, margin: "0 auto", width: "100%" }}>
          <h1 style={{ fontSize: 28, margin: 0 }}>{t("onboarding.welcomeTitle")}</h1>
          <p style={{ opacity: 0.8, margin: 0 }}>{t("onboarding.welcomeBody")}</p>
          <button className="pill-btn accent" onClick={() => setStep(1)}>
            <Play size={15} fill="currentColor" /> {t("onboarding.startListening")}
          </button>
          <button
            className="pill-btn"
            onClick={async () => {
              try { await signInWithGoogle(); } catch { /* ignore */ }
            }}
          >
            <LogIn size={15} /> {t("onboarding.signInOptional")}
          </button>
          <button className="pill-btn ghost" onClick={() => void askNotifications()}>
            <Bell size={15} /> {t("onboarding.allowNotifications")}
          </button>
          <p style={{ fontSize: 12, opacity: 0.6, margin: 0 }}>{t("onboarding.notificationsHint")}</p>
        </div>
      )}

      {step === 1 && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 16, maxWidth: 480, margin: "0 auto", width: "100%" }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{t("onboarding.languageTitle")}</h1>
          <p style={{ opacity: 0.8, margin: 0 }}>{t("onboarding.languageBody")}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["en", "bn", "hi"] as const).map((lang) => (
              <button
                key={lang}
                className={`pill-btn ${language === lang ? "accent" : ""}`}
                onClick={() => setLanguage(lang)}
              >
                <Globe size={14} /> {lang === "en" ? "English" : lang === "bn" ? "বাংলা" : "हिन्दी"}
              </button>
            ))}
          </div>
          <p style={{ fontSize: 12, opacity: 0.6, margin: 0 }}>{t("onboarding.regionHint")}</p>
          <button className="pill-btn accent" onClick={() => setStep(2)}>
            {t("onboarding.continue")}
          </button>
        </div>
      )}

      {step === 2 && (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16, maxWidth: 480, margin: "0 auto", width: "100%" }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{t("onboarding.followTitle")}</h1>
          <p style={{ opacity: 0.8, margin: 0 }}>{t("onboarding.followBody")}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="sync-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("onboarding.searchArtist")}
              aria-label={t("onboarding.searchArtist")}
            />
            <button className="pill-btn" onClick={() => { /* search is live */ }}>
              <Search size={14} />
            </button>
          </div>
          {searching && <p style={{ opacity: 0.6, margin: 0 }}>…</p>}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {results.map((a) => {
              const followed = isFollowing(a.key);
              return (
                <button
                  key={a.key}
                  className="setting-row"
                  style={{ background: "#1E1E26", border: "none", borderRadius: 8, padding: 8, cursor: "pointer", textAlign: "left" }}
                  onClick={() => toggleFollow(a.key)}
                >
                  <span className="setting-text">
                    <strong>{a.name}</strong>
                    <em>{followed ? t("onboarding.following") : t("onboarding.tapToFollow")}</em>
                  </span>
                  <Star size={16} fill={followed ? "#FF4D6D" : "none"} color={followed ? "#FF4D6D" : "#fff"} />
                </button>
              );
            })}
          </div>
          <button className="pill-btn accent" onClick={finish}>
            {t("onboarding.finish")}
          </button>
          <button className="pill-btn ghost" onClick={finish}>
            {t("onboarding.skip")}
          </button>
        </div>
      )}
    </div>
  );
}