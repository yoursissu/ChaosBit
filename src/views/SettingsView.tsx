import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Cloud,
  Copy,
  Download,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Moon,
  Keyboard,
  Info,
  Smartphone,
  Upload,
  Wifi,
  KeyRound,
  LogIn,
  Share2,
  Bell,
} from "lucide-react";
import { useApp } from "../state/store";
import { AudioPipeline, PipelineSummary } from "../components/AudioPipeline";
import { EQ_PRESETS } from "../lib/eqPresets";
import { useInstallPrompt } from "../lib/install";
import { isOwner } from "../lib/owner";
import { pushSupported, pushPermission, pushOptIn, setPushOptIn, subscribePush, unsubscribePush, pushServerAvailable, mutedArtists, unmuteArtist } from "../lib/push";
import { networkLabel } from "../lib/network";
import { setScrobbleConfig, scrobbleConfigured } from "../lib/scrobble";
import { clearInstanceHealth, getInstanceHealth, getCustomPipedInstance, getLastResolveDiagnostic, getResolveDiagnosticHistory, setCustomPipedInstance } from "../lib/streams";
import { installedVersion } from "../lib/updates";
import { redirectUrl } from "../lib/auth";
import {
  listSources,
  saveSource,
  deleteSource,
  newSourceId,
  normalizeBase,
  healthCheck,
  testSource,
  type Source,
} from "../lib/sources";
import type { Quality } from "../types";
import type { LibrarySnapshot } from "../lib/cloud";

const QUALITY_CHOICES: { value: Quality; label: string }[] = [
  { value: "high", label: "High" },
  { value: "balanced", label: "Balanced" },
  { value: "saver", label: "Saver" },
];

const TIER_LABEL: Record<Quality, string> = { high: "High", balanced: "Balanced", saver: "Data saver" };
const TIER_DETAIL: Record<Quality, string> = {
  high: "600 px artwork · preload on · High · best available",
  balanced: "300 px artwork · preload on · Balanced · ~128 kbps (~58 MB/h)",
  saver: "100 px artwork · no preload · Data saver · ~48 kbps (~21 MB/h)",
};

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="setting-row">
      <span className="setting-text">
        <strong>{label}</strong>
        {hint && <em>{hint}</em>}
      </span>
      <button
        className={`switch ${checked ? "on" : ""}`}
        onClick={() => onChange(!checked)}
        aria-pressed={checked}
        aria-label={label}
        type="button"
      >
        <span />
      </button>
    </label>
  );
}

export function SettingsView() {
  const {
    settings,
    updateSettings,
    setEqOpen,
    removeDownload,
    downloads,
    toast,
    clearHistory,
    setSleepTimer,
    network,
    audioTier,
    cloud,
    restoreFromCloud,
    exportLibraryFile,
    replaceLibrary,
    mergeLibrary,
    linkSyncCode,
    syncNow,
    remoteSession,
    resumeRemoteSession,
    dismissRemoteSession,
    authConfigured,
    account,
    signInWithGoogle,
    signOutAccount,
    navigate,
  } = useApp();
  const [codeInput, setCodeInput] = useState("");
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [scrobbleCfg, setScrobbleCfg] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("chaosbit:scrobble:v1") ?? "{}") as {
        lastfmApiKey?: string;
        lastfmApiSecret?: string;
        lastfmSessionKey?: string;
        listenbrainzToken?: string;
      };
    } catch {
      return {};
    }
  });
  const [sources, setSources] = useState<Source[]>(() => listSources());
  const [customPiped, setCustomPiped] = useState(() => getCustomPipedInstance());
  const [serverStatus, setServerStatus] = useState(() => getInstanceHealth());
  const [srcForm, setSrcForm] = useState<Partial<Source> | null>(null);
  const [srcBusy, setSrcBusy] = useState<string | null>(null);
  const { canInstall, installed, promptInstall } = useInstallPrompt();
  const [pushServer, setPushServer] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [muted, setMuted] = useState<string[]>(() => mutedArtists());
  const [pendingImport, setPendingImport] = useState<LibrarySnapshot | null>(null);
  const [importSettings, setImportSettings] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void pushServerAvailable().then(setPushServer);
  }, []);
  useEffect(() => {
    setServerStatus(getInstanceHealth());
  }, []);

  const applySleep = (minutes: number | null, mode: "minutes" | "track" = "minutes") => {
    setSleepTimer(minutes, mode);
  };

  const updateScrobble = (patch: Partial<typeof scrobbleCfg>) => {
    const next = { ...scrobbleCfg, ...patch };
    setScrobbleCfg(next);
    try {
      localStorage.setItem("chaosbit:scrobble:v1", JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setScrobbleConfig(next);
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as any;
      if (!parsed || typeof parsed !== "object") throw new Error("Not a valid backup");
      if (parsed.format !== "chaosbit-library") throw new Error("This is not a ChaosBit library backup");
      if (parsed.version !== 1) {
        if (typeof parsed.version === "number" && parsed.version > 1) {
          throw new Error("This backup is from a newer version");
        }
        throw new Error("Unsupported backup version");
      }
      const snapshot: LibrarySnapshot = {
        liked: Array.isArray(parsed.liked) ? parsed.liked : [],
        playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        playCounts: parsed.playCounts && typeof parsed.playCounts === "object" ? parsed.playCounts : {},
        artistPlays: parsed.artistPlays && typeof parsed.artistPlays === "object" ? parsed.artistPlays : {},
        listenedSeconds: Number.isFinite(parsed.listenedSeconds) ? parsed.listenedSeconds : 0,
        settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : undefined,
        follows: Array.isArray(parsed.follows) ? parsed.follows : [],
      };
      setPendingImport(snapshot);
      setImportSettings(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not read backup file");
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const confirmReplace = () => {
    if (!pendingImport) return;
    replaceLibrary(pendingImport);
    setPendingImport(null);
  };

  const confirmMerge = () => {
    if (!pendingImport) return;
    mergeLibrary(pendingImport, importSettings);
    setPendingImport(null);
  };

  return (
    <div className="view">
      <header className="view-head">
        <h1>Settings</h1>
        <p>Playback, audio and appearance. Everything lives on this device until you back the library up to the cloud.</p>
      </header>

      <section className="settings-card">
        <h2>Playback</h2>
        <label className="setting-row slider-row">
          <span className="setting-text">
            <strong>Crossfade</strong>
            <em>{settings.crossfade === 0 ? "Off — tracks change at the end" : `${settings.crossfade}s of overlap between tracks`}</em>
          </span>
          <input
            className="range"
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={settings.crossfade}
            onChange={(e) => updateSettings({ crossfade: parseFloat(e.target.value) })}
            style={{
              background: `linear-gradient(to right, var(--accent) ${(settings.crossfade / 12) * 100}%, var(--track) ${(settings.crossfade / 12) * 100}%)`,
            }}
          />
        </label>
        <Toggle
          label="Gapless playback"
          hint="Start the next track in the preloaded slot the instant this one ends."
          checked={settings.gapless}
          onChange={(v) => updateSettings({ gapless: v })}
        />
        <Toggle
          label="Skip silence"
          hint="Detect long silent stretches and jump over them."
          checked={settings.skipSilence}
          onChange={(v) => updateSettings({ skipSilence: v })}
        />
        <BackgroundPlaybackRow />
        <label className="setting-row slider-row">
          <span className="setting-text">
            <strong>Playback speed</strong>
            <em>{settings.speed.toFixed(2)}× — pitch-preserving</em>
          </span>
          <input
            className="range"
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={settings.speed}
            onChange={(e) => updateSettings({ speed: parseFloat(e.target.value) })}
            style={{
              background: `linear-gradient(to right, var(--accent) ${((settings.speed - 0.5) / 1.5) * 100}%, var(--track) ${((settings.speed - 0.5) / 1.5) * 100}%)`,
            }}
          />
        </label>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Repeat</strong>
            <em>Loop the queue or the current track</em>
          </span>
          <div className="segmented">
            {(["off", "all", "one"] as const).map((mode) => (
              <button
                key={mode}
                className={settings.repeat === mode ? "active" : ""}
                onClick={() => updateSettings({ repeat: mode })}
              >
                {mode === "off" ? "Off" : mode === "all" ? "All" : "One"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-card">
        <h2>Audio</h2>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Equalizer</strong>
            <em>
              {settings.eqEnabled ? `Active — ${settings.eqPreset} preset` : "Bypassed"} · 10 bands, ±12 dB
            </em>
          </span>
          <div className="row-actions">
            <button className="pill-btn" onClick={() => setEqOpen(true)}>
              <SlidersHorizontal size={14} /> Open EQ
            </button>
            <button
              className={`switch ${settings.eqEnabled ? "on" : ""}`}
              onClick={() => updateSettings({ eqEnabled: !settings.eqEnabled })}
              aria-label="Enable equalizer"
            >
              <span />
            </button>
          </div>
        </div>
        <Toggle
          label="Auto-cache played songs"
          hint="Save each played track for offline playback. Uses device storage."
          checked={settings.autoCache}
          onChange={(v) => updateSettings({ autoCache: v })}
        />
        <Toggle
          label="Auto-cache on mobile data"
          hint="Also auto-cache when on a cellular connection. Off by default."
          checked={settings.autoCacheOnMobileData}
          onChange={(v) => updateSettings({ autoCacheOnMobileData: v })}
        />
        <div className="setting-row">
          <span className="setting-text">
            <strong>Download storage limit</strong>
            <small>Evict oldest auto-cached tracks when exceeded. Manual downloads are never removed.</small>
          </span>
          <select
            className="pill-btn"
            value={settings.storageLimitMB == null ? "unlimited" : String(settings.storageLimitMB)}
            onChange={(e) => {
              const v = e.target.value;
              updateSettings({ storageLimitMB: v === "unlimited" ? null : Number(v) });
            }}
          >
            <option value="250">250 MB</option>
            <option value="500">500 MB</option>
            <option value="1024">1 GB</option>
            <option value="2048">2 GB</option>
            <option value="unlimited">Unlimited</option>
          </select>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Offline storage used</strong>
            <small>{Object.values(downloads).reduce((s, d) => s + (d.size || 0), 0) === 0 ? "Nothing saved yet" : `${(Object.values(downloads).reduce((s, d) => s + (d.size || 0), 0) / (1024 * 1024)).toFixed(1)} MB across ${Object.keys(downloads).length} track${Object.keys(downloads).length === 1 ? "" : "s"}`}</small>
          </span>
        </div>
        <Toggle
          label="Loudness normalization"
          hint="Compress dynamic range so tracks play at a similar volume."
          checked={settings.normalize}
          onChange={(v) => updateSettings({ normalize: v })}
        />
        <div className="setting-row">
          <span className="setting-text">
            <strong>Audio pipeline</strong>
            <PipelineSummary />
          </span>
          <button className="pill-btn" onClick={() => setPipelineOpen(true)}>
            <Activity size={14} /> Inspect
          </button>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Quick presets</strong>
            <em>Tap to apply instantly</em>
          </span>
          <div className="chip-row small">
            {EQ_PRESETS.slice(0, 6).map((p) => (
              <button
                key={p.name}
                className={`chip ${settings.eqPreset === p.name ? "active" : ""}`}
                onClick={() => updateSettings({ eqGains: p.gains, eqPreset: p.name, eqEnabled: true })}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Sleep timer</strong>
            <em>Pause automatically</em>
          </span>
          <div className="chip-row small">
            {[15, 30, 60].map((m) => (
              <button key={m} className="chip" onClick={() => applySleep(m)}>
                <Moon size={12} /> {m}m
              </button>
            ))}
            <button className="chip" onClick={() => applySleep(0, "track")}>
              After track
            </button>
            <button className="chip ghost" onClick={() => applySleep(null)}>
              Off
            </button>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <h2>
          <Wifi size={16} /> Network &amp; audio quality
        </h2>
        <p className="settings-note">
          This profile now also picks the audio stream's bitrate band: Saver ~48 kbps, Balanced ~128 kbps,
          High best available. Artwork resolution and preloading follow the same profile.
        </p>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Current connection</strong>
            <em>
              {networkLabel(network)} · {TIER_LABEL[audioTier]} profile
              {network.saveData ? " · browser Data Saver on" : ""}
            </em>
          </span>
          <span className="badge ghost">{TIER_DETAIL[audioTier]}</span>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>On Wi-Fi</strong>
            <em>Applied to Wi-Fi and Ethernet connections</em>
          </span>
          <div className="segmented">
            {QUALITY_CHOICES.map((q) => (
              <button
                key={q.value}
                className={settings.qualityWifi === q.value ? "active" : ""}
                onClick={() => updateSettings({ qualityWifi: q.value })}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>On mobile data</strong>
            <em>Applied to cellular connections</em>
          </span>
          <div className="segmented">
            {QUALITY_CHOICES.map((q) => (
              <button
                key={q.value}
                className={settings.qualityMobile === q.value ? "active" : ""}
                onClick={() => updateSettings({ qualityMobile: q.value })}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      </section>


      <section className="settings-card">
        <h2>Appearance</h2>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Theme</strong>
            <em>Frosted-glass Material 3 surfaces in a light or dark ramp</em>
          </span>
          <div className="segmented">
            {(["dark", "light", "system"] as const).map((mode) => (
              <button
                key={mode}
                className={settings.theme === mode ? "active" : ""}
                onClick={() => updateSettings({ theme: mode })}
              >
                {mode === "dark" ? "Dark" : mode === "light" ? "Light" : "System"}
              </button>
            ))}
          </div>
        </div>
        <label className="setting-row slider-row">
          <span className="setting-text">
            <strong>Liquid glass</strong>
            <em>
              {settings.navGlass === 0
                ? "Off — a flat, opaque nav bar"
                : `${settings.navGlass}% refraction on the floating nav bar`}
            </em>
          </span>
          <input
            className="range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={settings.navGlass}
            aria-label="Liquid glass intensity"
            onChange={(e) => updateSettings({ navGlass: Number(e.target.value) })}
            style={{
              background: `linear-gradient(to right, var(--accent) ${settings.navGlass}%, var(--track) ${settings.navGlass}%)`,
            }}
          />
        </label>
        <Toggle
          label="Dynamic theming"
          hint="Pull the accent colour from the current album artwork."
          checked={settings.dynamicTheme}
          onChange={(v) => updateSettings({ dynamicTheme: v })}
        />
        <Toggle
          label="Animated canvas"
          hint="Live waveform in the now-playing screen."
          checked={settings.animatedCanvas}
          onChange={(v) => updateSettings({ animatedCanvas: v })}
        />
        <Toggle
          label="Bar visualizer"
          hint="Slim spectrum behind the player bar."
          checked={settings.visualizer}
          onChange={(v) => updateSettings({ visualizer: v })}
        />
      </section>

      <section className="settings-card">
        <h2>
          <Smartphone size={16} /> Install
        </h2>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Install ChaosBit</strong>
            <em>
              {installed
                ? "Installed — ChaosBit now opens in its own window from your home screen or app menu."
                : canInstall
                  ? "Add ChaosBit to your device: full-screen window, its own icon, offline shell."
                  : "Use your browser's install option — Chrome/Edge: the install icon in the address bar; Safari: Share → Add to Home Screen."}
            </em>
          </span>
          {installed ? (
            <span className="badge">Installed</span>
          ) : (
            <button className="pill-btn accent" disabled={!canInstall} onClick={() => void promptInstall()}>
              <Download size={14} /> {canInstall ? "Install app" : "Not offered yet"}
            </button>
          )}
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Offline app shell</strong>
            <em>
              A service worker keeps the interface cached, so ChaosBit opens without a connection. Saved downloads stay
              playable because they live in IndexedDB on this device.
            </em>
          </span>
          <span className="badge ghost">service worker</span>
        </div>
      </section>

      <section className="settings-card">
        <h2>
          <Bell size={16} /> Notifications
        </h2>
        <div className="setting-row">
          <span className="setting-text">
            <strong>New release alerts</strong>
            <em>
              {!pushSupported()
                ? "Push is not supported in this browser. What's New stays the source of truth."
                : pushPermission() === "denied"
                  ? "Notifications are blocked. Re-enable them in your browser or system settings, then try again."
                  : pushServer === false
                    ? "Push needs the release-alerts function deployed. What's New still lists new releases."
                    : pushOptIn()
                      ? "You will be alerted when a followed artist releases new music."
                      : "Get a push when a followed artist drops a song."}
            </em>
          </span>
          <button
            className={`switch ${pushOptIn() && pushPermission() === "granted" && pushServer !== false ? "on" : ""}`}
            disabled={pushBusy || !pushSupported() || pushPermission() === "denied" || pushServer === false}
            onClick={async () => {
              setPushBusy(true);
              try {
                if (pushOptIn()) {
                  await unsubscribePush();
                  setPushOptIn(false);
                } else {
                  const sub = await subscribePush();
                  if (sub) setPushOptIn(true);
                }
              } finally {
                setPushBusy(false);
              }
            }}
            aria-pressed={pushOptIn()}
            aria-label="New release alerts"
            type="button"
          >
            <span />
          </button>
        </div>
        {muted.length > 0 && (
          <div className="setting-row">
            <span className="setting-text">
              <strong>Muted artists</strong>
              <em>{muted.join(", ")}</em>
            </span>
            <button className="pill-btn ghost" onClick={() => {
              for (const a of muted) unmuteArtist(a);
              setMuted([]);
            }}>
              Unmute all
            </button>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>
          <KeyRound size={16} /> Account
        </h2>
        {account ? (
          <>
            <div className="setting-row">
              <span className="account-chip">
                {account.avatar ? (
                  <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
                ) : (
                  <span className="account-fallback">{account.name.slice(0, 1).toUpperCase()}</span>
                )}
                <span className="setting-text">
                  <strong>{account.name}</strong>
                  <em>{account.email}</em>
                </span>
              </span>
              <button className="pill-btn" onClick={() => void signOutAccount()}>
                Sign out
              </button>
            </div>
            <p className="settings-note">
              Signed in with Google through Supabase. Cloud sync now attaches this library to your account, so another
              device signed into the same account can restore it without the sync code.
            </p>
          </>
        ) : (
          <>
            <div className="setting-row">
              <span className="setting-text">
                <strong>Sign in with Google</strong>
                <em>
                  {authConfigured
                    ? "Attach your library backup to your Google account."
                    : "Supabase is not configured in this build."}
                </em>
              </span>
              <button className="pill-btn accent" disabled={!authConfigured} onClick={() => void signInWithGoogle()}>
                <LogIn size={14} /> Continue with Google
              </button>
            </div>
            <p className="settings-note">
              Requires the Google provider in Supabase (Authentication → Providers → Google) backed by a Google Cloud
              OAuth client. Until that exists, this button reports the provider error rather than pretending to sign in.
            </p>
            <div className="setting-row">
              <span className="setting-text">
                <strong>Redirect URL</strong>
                <em>Add this URL to the allow-list in Supabase and Google Cloud.</em>
              </span>
              <code className="sync-code">{redirectUrl()}</code>
              <button
                className="pill-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(redirectUrl()).then(
                    () => toast("Redirect URL copied"),
                    () => toast("Could not copy")
                  );
                }}
              >
                <Copy size={14} /> Copy
              </button>
            </div>
          </>
        )}
      </section>

      <section className="settings-card">
        <h2>
          <Cloud size={16} /> Cloud sync
        </h2>
        <p className="settings-note">
          Liked songs, playlists, listening history and settings are backed up to Supabase under a private sync code.
          Enter the same code on another device to pull that library down. Offline downloads stay on each device.
        </p>
        {cloud.configured ? (
          <>
            <div className="setting-row">
              <span className="setting-text">
                <strong>Sync status</strong>
                <em>
                  {cloud.busy
                    ? "Syncing…"
                    : cloud.error
                      ? `Sync failed — ${cloud.error} · Retry`
                      : cloud.lastSync
                        ? `Synced · ${new Date(cloud.lastSync).toLocaleString()}`
                        : "Not synced yet"}
                </em>
              </span>
              <div className="row-actions">
                <button className="pill-btn accent" disabled={cloud.busy} onClick={() => void syncNow()}>
                  <Upload size={14} /> Sync now
                </button>
                <button
                  className="pill-btn"
                  disabled={cloud.busy}
                  onClick={() => {
                    if (window.confirm("Replace this device's library with the cloud copy?")) void restoreFromCloud();
                  }}
                >
                  <Download size={14} /> Restore
                </button>
                {cloud.error && (
                  <button className="pill-btn" disabled={cloud.busy} onClick={() => void syncNow()}>
                    Retry
                  </button>
                )}
              </div>
            </div>
            {remoteSession && (
              <div className="setting-row">
                <span className="setting-text">
                  <strong>
                    Continue “{remoteSession.queue[remoteSession.index]?.title ?? "this song"}” at {Math.floor(remoteSession.positionSeconds / 60)}:{String(Math.floor(remoteSession.positionSeconds % 60)).padStart(2, "0")} from your other phone?
                  </strong>
                  <em>Restoring stays paused until you press play.</em>
                </span>
                <div className="row-actions">
                  <button className="pill-btn accent" disabled={cloud.busy} onClick={() => void resumeRemoteSession()}>
                    Resume
                  </button>
                  <button className="pill-btn" onClick={dismissRemoteSession}>
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            <div className="setting-row">
              <span className="setting-text">
                <strong>Sync code</strong>
                <em>Keep it private — it is the only key to your backup.</em>
              </span>
              <div className="row-actions">
                <code className="sync-code">{cloud.syncCode}</code>
                <button
                  className="pill-btn"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(cloud.syncCode)
                      .then(() => toast("Sync code copied"))
                      .catch(() => toast("Could not copy — select the code manually"));
                  }}
                >
                  <Copy size={14} /> Copy
                </button>
              </div>
            </div>
            <div className="setting-row">
              <span className="setting-text">
                <strong>Use another code</strong>
                <em>Paste the code from your other device, then Restore.</em>
              </span>
              <form
                className="sync-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (linkSyncCode(codeInput)) setCodeInput("");
                  else toast("That does not look like a sync code");
                }}
              >
                <input
                  className="sync-input"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="32-character sync code"
                  aria-label="Sync code"
                  spellCheck={false}
                />
                <button className="pill-btn" type="submit" disabled={codeInput.trim().length < 24}>
                  Link
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="setting-row">
            <span className="setting-text">
              <strong>Not configured</strong>
              <em>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect this build to Supabase.</em>
            </span>
            <span className="badge ghost">offline only</span>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Scrobbling</h2>
        <p className="settings-note">
          Send now-playing and scrobble events to Last.fm and ListenBrainz. Leave fields blank to disable a service.
        </p>
        <div className="setting-row">
          <span className="setting-text"><strong>Last.fm API key</strong></span>
          <input className="sync-input" value={scrobbleCfg.lastfmApiKey ?? ""} onChange={(e) => updateScrobble({ lastfmApiKey: e.target.value })} placeholder="API key" />
        </div>
        <div className="setting-row">
          <span className="setting-text"><strong>Last.fm API secret</strong></span>
          <input className="sync-input" type="password" value={scrobbleCfg.lastfmApiSecret ?? ""} onChange={(e) => updateScrobble({ lastfmApiSecret: e.target.value })} placeholder="API secret" />
        </div>
        <div className="setting-row">
          <span className="setting-text"><strong>Last.fm session key</strong><em>Obtain via Last.fm auth flow</em></span>
          <input className="sync-input" value={scrobbleCfg.lastfmSessionKey ?? ""} onChange={(e) => updateScrobble({ lastfmSessionKey: e.target.value })} placeholder="Session key" />
        </div>
        <div className="setting-row">
          <span className="setting-text"><strong>ListenBrainz token</strong></span>
          <input className="sync-input" type="password" value={scrobbleCfg.listenbrainzToken ?? ""} onChange={(e) => updateScrobble({ listenbrainzToken: e.target.value })} placeholder="User token" />
        </div>
        <div className="setting-row">
          <span className="setting-text"><strong>Status</strong></span>
          <span className="badge ghost">
            Last.fm {scrobbleConfigured().lastfm ? "on" : "off"} · ListenBrainz {scrobbleConfigured().listenbrainz ? "on" : "off"}
          </span>
        </div>
      </section>

      <section className="settings-card">
        <h2>Pluggable sources</h2>
        <p className="settings-note">
          Register module sources (audio catalogs or metadata providers). Health-check pings the base URL; Test hits
          <code> /search?q=...</code>.
        </p>
        {sources.map((s) => (
          <div key={s.id} className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="setting-text">
                <strong>{s.name}</strong>
                <em>{s.baseUrl} · {s.type}{s.enabled ? "" : " · disabled"}</em>
              </span>
              <div className="row-actions">
                <button className="pill-btn" disabled={srcBusy === s.id} onClick={async () => { setSrcBusy(s.id); await healthCheck(s); setSources(listSources()); setSrcBusy(null); toast("Health check done"); }}>
                  Health
                </button>
                <button className="pill-btn" disabled={srcBusy === s.id} onClick={async () => { setSrcBusy(s.id); const r = await testSource(s); setSources(listSources()); setSrcBusy(null); toast(r.message); }}>
                  Test
                </button>
                <button className="pill-btn" onClick={() => setSrcForm(s)}>Edit</button>
                <button className="pill-btn danger" onClick={() => { deleteSource(s.id); setSources(listSources()); toast("Source removed"); }}>Remove</button>
              </div>
            </div>
            {s.lastHealth && (
              <em style={{ fontSize: 12, color: s.lastHealth.ok ? "var(--accent)" : "#ff9a9a" }}>
                {s.lastHealth.ok ? "✓" : "✗"} {s.lastHealth.message} · {new Date(s.lastHealth.at).toLocaleTimeString()}
              </em>
            )}
          </div>
        ))}
        {srcForm ? (
          <div className="setting-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <input className="sync-input" placeholder="Name" value={srcForm.name ?? ""} onChange={(e) => setSrcForm({ ...srcForm, name: e.target.value })} />
            <input className="sync-input" placeholder="Base URL (https://...)" value={srcForm.baseUrl ?? ""} onChange={(e) => setSrcForm({ ...srcForm, baseUrl: e.target.value })} />
            <select className="sync-input" value={srcForm.type ?? "generic"} onChange={(e) => setSrcForm({ ...srcForm, type: e.target.value as Source["type"] })}>
              <option value="generic">generic</option>
              <option value="subsonic">subsonic</option>
              <option value="custom">custom</option>
            </select>
            <label className="setting-row">
              <span className="setting-text"><strong>Enabled</strong></span>
              <button className={`switch ${srcForm.enabled !== false ? "on" : ""}`} onClick={() => setSrcForm({ ...srcForm, enabled: srcForm.enabled === false })} type="button"><span /></button>
            </label>
            <div className="row-actions">
              <button className="pill-btn accent" onClick={() => {
                const src: Source = {
                  id: srcForm.id ?? newSourceId(),
                  name: (srcForm.name ?? "").trim() || "Untitled source",
                  baseUrl: normalizeBase(srcForm.baseUrl ?? ""),
                  type: (srcForm.type as Source["type"]) ?? "generic",
                  headers: srcForm.headers ?? {},
                  enabled: srcForm.enabled !== false,
                };
                saveSource(src);
                setSources(listSources());
                setSrcForm(null);
                toast("Source saved");
              }}>Save</button>
              <button className="pill-btn" onClick={() => setSrcForm(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="pill-btn accent" onClick={() => setSrcForm({ enabled: true, type: "generic" })}>Add source</button>
        )}
      </section>

      <section className="settings-card">
        <h2>Storage</h2>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Offline downloads</strong>
            <em>{Object.keys(downloads).length} tracks saved in this browser</em>
          </span>
                    <button className="pill-btn danger" onClick={() => { Object.keys(downloads).forEach((id) => void removeDownload(id)); }} >
            <Trash2 size={14} /> Remove all
          </button>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Duplicates & cleanup</strong>
            <em>Find duplicate songs and tidy missing info</em>
          </span>
          <button className="pill-btn" onClick={() => navigate({ type: "duplicates" })}>
            Open
          </button>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Back up library to file</strong>
            <em>Liked songs, playlists and history as one JSON file</em>
          </span>
          <button className="pill-btn" onClick={() => void exportLibraryFile()}>
            <Download size={14} /> Back up
          </button>
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Restore library from file</strong>
            <em>Pick a ChaosBit backup JSON</em>
          </span>
          <button className="pill-btn" onClick={() => importInputRef.current?.click()}>
            <Upload size={14} /> Restore
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="setting-row">
          <span className="setting-text">
            <strong>Reset</strong>
            <em>Clear history and stats. Playlists are kept.</em>
          </span>
          <button className="pill-btn" onClick={clearHistory}>
            <RotateCcw size={14} /> Reset stats
          </button>
        </div>
      </section>

      <section className="settings-card">
        <h2>
          <Keyboard size={16} /> Shortcuts
        </h2>
        <div className="shortcut-grid">
          {[
            ["Space", "Play / pause"],
            ["Shift + →", "Next track"],
            ["Shift + ←", "Previous track"],
            ["← / →", "Seek ±5s"],
            ["↑ / ↓", "Volume"],
            ["M", "Mute"],
            ["L", "Like track"],
            ["S", "Shuffle"],
            ["R", "Cycle repeat"],
            ["N", "Now playing"],
            ["Q", "Queue"],
            ["Esc", "Close panels"],
          ].map(([key, action]) => (
            <div className="shortcut" key={key}>
              <kbd>{key}</kbd>
              <span>{action}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="settings-card about">
        <img src="/logo.jpg" alt="ChaosBit icon" className="about-logo" />
        <div>
          <h2>
            <Info size={16} /> About ChaosBit
          </h2>
          <p>
            A cosmic music streaming client with a dual-slot crossfade engine, gapless playback, a ten-band Web Audio
            equalizer, synced lyrics and offline downloads. Music previews and metadata come from the Apple iTunes
            catalog; lyrics from LRCLIB and Lyrics.ovh. ChaosBit hosts no media files.
          </p>
          <span className="badge ghost">Version 1.0.0 · Built for the browser</span>
        </div>
      </section>

      <section className="settings-card">
        <h2>Song servers (advanced)</h2>
        <label className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <span className="setting-text">
            <strong>Custom Piped instance URL</strong>
            <em>When set, this server is tried first. Leave empty for automatic.</em>
          </span>
          <input
            className="input"
            type="url"
            value={customPiped}
            placeholder="https://pipedapi.example.com"
            onChange={(e) => setCustomPiped(e.target.value)}
            onBlur={() => {
              const ok = setCustomPipedInstance(customPiped);
              if (!ok) toast("Invalid instance URL");
              setServerStatus(getInstanceHealth());
            }}
          />
        </label>
        <div className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <span className="setting-text">
            <strong>Server status</strong>
            <em>Green = healthy, red = failed (5 minute cooldown)</em>
          </span>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
            {serverStatus.map((s) => (
              <li key={s.instance} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0" }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.instance}</span>
                <span>
                  search{" "}
                  <span style={{ color: s.health.search.ok === false ? "#ff4d6d" : s.health.search.ok === true ? "#22c55e" : "#9ca3af" }}>●</span>
                  {" "}streams{" "}
                  <span style={{ color: s.health.streams.ok === false ? "#ff4d6d" : s.health.streams.ok === true ? "#22c55e" : "#9ca3af" }}>●</span>
                </span>
              </li>
            ))}
          </ul>
          <button className="pill-btn" onClick={() => { clearInstanceHealth(); setServerStatus(getInstanceHealth()); toast("Server health reset"); }}>
            Reset server health
          </button>
        </div>
        {isOwner(account) && (
          <div className="setting-row" style={{ marginTop: 8 }}>
            <span className="setting-text">
              <strong>Stream Health</strong>
              <em>Admin dashboard for stream hosts</em>
            </span>
            <button className="pill-btn accent" onClick={() => navigate({ type: "stream-health" })}>
              Open
            </button>
          </div>
        )}
      </section>

      <section className="settings-card">
        <h2>Playback diagnostics (debug)</h2>
        <div className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <span className="setting-text">
            <strong>Last resolve</strong>
            <em>
              {(() => {
                const d = getLastResolveDiagnostic();
                if (!d) return "No diagnostic recorded yet";
                return `${d.source} · ${new Date(d.finishedAt).toLocaleTimeString()}`;
              })()}
            </em>
          </span>
          <pre style={{ fontSize: 11, whiteSpace: "pre-wrap", margin: 0 }}>
            {(() => {
              const d = getLastResolveDiagnostic();
              return d ? JSON.stringify(d, null, 2) : "";
            })()}
          </pre>
          <button
            className="pill-btn"
            onClick={() => {
              const d = getLastResolveDiagnostic();
              if (!d) { toast("No diagnostic to copy"); return; }
              void navigator.clipboard?.writeText(JSON.stringify(d, null, 2)).then(
                () => toast("Diagnostics copied"),
                () => toast("Could not copy")
              );
            }}
          >
            <Copy size={14} /> Copy diagnostics
          </button>
          <button
            className="pill-btn"
            onClick={async () => {
              const history = getResolveDiagnosticHistory();
              if (!history.length) { toast("No diagnostic to share"); return; }
              const version = await installedVersion();
              const hostOf = (u?: string) => { try { return u ? new URL(u).host : ""; } catch { return u || ""; } };
              const lines: string[] = [];
              lines.push(`ChaosBit diagnostics — v${version} — ${new Date().toLocaleString()}`);
              const ua = navigator.userAgent;
              const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : "Desktop";
              const webview = /wv\)/i.test(ua) || /WebView/i.test(ua) ? "WebView" : "Browser";
              lines.push(`Device: ${os} (${webview}) · Network: ${networkLabel(network)} · Quality: ${TIER_LABEL[audioTier]}`);
              lines.push("");
              history.forEach((d, idx) => {
                lines.push(`${idx + 1}) ${d.title} — ${d.artist} · ${new Date(d.startedAt).toLocaleTimeString()} · source: ${d.source}${d.videoId ? " · video " + d.videoId : ""}`);
                if (d.itag || d.mimeType || d.bitrate) {
                  lines.push(`   ${[d.itag ? "itag " + d.itag : "", d.mimeType || "", d.bitrate ? d.bitrate + " kbps" : ""].filter(Boolean).join(" · ")}`);
                }
                for (const a of d.attempts) {
                  const status = a.ok ? "ok" : `FAILED${a.status ? " " + a.status : ""}${a.error ? ": " + a.error : ""}`;
                  lines.push(`   ${a.stage} ${hostOf(a.instance)} — ${status}${a.ms ? ` (${a.ms}ms)` : ""}`);
                }
                if (d.error) lines.push(`   error: ${d.error}`);
                lines.push("");
              });
              lines.push("Instance health:");
              for (const s of getInstanceHealth()) {
                const st = s.health.streams.ok === true ? "up" : s.health.streams.ok === false ? "down" : "unknown";
                lines.push(`  ${hostOf(s.instance)} (${s.source}) — ${st}`);
              }
              const text = lines.join("\n");
              try {
                const { Share } = await import("@capacitor/share");
                await Share.share({ title: "ChaosBit diagnostics", text, dialogTitle: "Share diagnostics" });
              } catch {
                try {
                  await navigator.clipboard?.writeText(text);
                  toast("Diagnostics copied");
                } catch {
                  toast("Could not share");
                }
              }
            }}
          >
            <Share2 size={14} /> Share diagnostics
          </button>
        </div>
      </section>

      <section className="settings-card">
        <h2>Accessibility</h2>
        <Toggle
          label="Reduce motion"
          hint="Forces a static visualizer and disables scrolling text. Matches the OS setting."
          checked={settings.reduceMotion}
          onChange={(v) => updateSettings({ reduceMotion: v })}
        />
      </section>

      {pendingImport && (
        <div className="np-sheet" onClick={() => setPendingImport(null)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <h3 className="np-sheet-title">Restore library from file</h3>
            <p className="np-sheet-note">
              {pendingImport.liked.length} liked · {pendingImport.playlists.length} playlists · {pendingImport.history.length} history
            </p>
            <label className="setting-row">
              <span className="setting-text">
                <strong>Also restore settings</strong>
                <em>Keep your current settings if off</em>
              </span>
              <button
                className={`switch ${importSettings ? "on" : ""}`}
                onClick={() => setImportSettings((v) => !v)}
                type="button"
                aria-pressed={importSettings}
              >
                <span />
              </button>
            </label>
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button className="pill-btn danger" onClick={confirmReplace}>
                Replace library
              </button>
              <button className="pill-btn accent" onClick={confirmMerge}>
                Merge with current
              </button>
              <button className="pill-btn" onClick={() => setPendingImport(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {pipelineOpen && <AudioPipeline onClose={() => setPipelineOpen(false)} />}
    </div>
  );
}

/** Android background playback status, with the permission action that fixes it. */
function BackgroundPlaybackRow() {
  const { bgPermission, requestBackgroundPermission, openBackgroundSettings } = useApp();
  // Browsers allow background audio without a permission, so nothing to show.
  if (bgPermission === "unsupported") return null;
  const granted = bgPermission === "granted";
  return (
    <div className="setting-row">
      <span className="setting-text">
        <strong>Background playback</strong>
        <em>
          {granted
            ? "On — music keeps playing with the screen off, with controls in the notification."
            : bgPermission === "denied"
              ? "Notifications are off. Android may stop the song when you leave the app."
              : "Allow notifications so Android keeps the song playing when you leave the app."}
        </em>
      </span>
      <div className="row-actions">
        {!granted && (
          <button
            className="pill-btn accent"
            onClick={() => {
              void (bgPermission === "denied" ? openBackgroundSettings() : requestBackgroundPermission());
            }}
          >
            {bgPermission === "denied" ? "Open settings" : "Allow"}
          </button>
        )}
        {granted && <span style={{ fontSize: 12, opacity: 0.65 }}>Allowed</span>}
      </div>
    </div>
  );
}
