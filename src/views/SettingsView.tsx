import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Accessibility,
  Activity,
  Archive,
  AudioLines,
  Bell,
  BellOff,
  Bug,
  ChevronRight,
  Cloud,
  Contrast,
  Copy,
  Database,
  Download,
  Droplets,
  FastForward,
  Gauge,
  HardDrive,
  Info,
  KeyRound,
  Keyboard,
  Layers,
  LogIn,
  Moon,
  Palette,
  Play,
  Radio,
  Repeat,
  RotateCcw,
  Share2,
  Signal,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  Volume2,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "../state/store";
import { AudioPipeline, PipelineSummary } from "../components/AudioPipeline";
import { ThemeSection } from "../components/ThemeSection";
import { MyServerField } from "../components/MyServerField";
import { EQ_PRESETS } from "../lib/eqPresets";
import { useInstallPrompt } from "../lib/install";
import { isOwner } from "../lib/owner";
import { pushSupported, pushPermission, pushOptIn, setPushOptIn, subscribePush, unsubscribePush, pushServerAvailable, mutedArtists, unmuteArtist } from "../lib/push";
import { networkLabel } from "../lib/network";
import { setScrobbleConfig, scrobbleConfigured } from "../lib/scrobble";
import { getInstanceHealth, getLastResolveDiagnostic, getResolveDiagnosticHistory, isSimulateBlocked, isSimulateUnreachable, scrubDiagnostic, scrubDiagnostics, setSimulateBlocked, setSimulateUnreachable } from "../lib/streams";
import { installedVersion } from "../lib/updates";
import { redirectUrl } from "../lib/auth";
import type { Quality } from "../types";
import type { LibrarySnapshot } from "../lib/cloud";

const QUALITY_CHOICES: { value: Quality; label: string }[] = [
  { value: "high", label: "High" },
  { value: "balanced", label: "Balanced" },
  { value: "saver", label: "Saver" },
];

const TIER_LABEL: Record<Quality, string> = { high: "High", balanced: "Balanced", saver: "Data saver" };

/** One grouped card: a small title and a stack of rows. */
function Section({ title, icon: Icon, children }: { title: string; icon?: LucideIcon; children: ReactNode }) {
  return (
    <section className="set-card">
      <h2 className="set-card-title">
        {Icon && <Icon size={15} />}
        {title}
      </h2>
      <div className="set-group">{children}</div>
    </section>
  );
}

/**
 * A settings row: icon, title, muted subtitle, and a control.
 * Set `stack` for a wide control: it goes below the text, not beside it.
 */
function Row({
  icon: Icon,
  title,
  sub,
  right,
  children,
  slider,
  stack,
}: {
  icon?: LucideIcon;
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  stack?: boolean;
  slider?: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string };
}) {
  return (
    <div
      className={`set-row ${slider ? "has-slider" : ""} ${children ? "has-block" : ""} ${
        stack ? "is-stacked" : ""
      }`}
    >
      <div className="set-main">
        {Icon && (
          <span className="set-icon" aria-hidden="true">
            <Icon size={17} />
          </span>
        )}
        <div className="set-copy">
          <span className="set-title">{title}</span>
          {sub && <span className="set-sub">{sub}</span>}
        </div>
        {!stack && right !== undefined && <div className="set-side">{right}</div>}
      </div>
      {stack && right !== undefined && <div className="set-under">{right}</div>}
      {slider && (
        <input
          className="range set-slider"
          type="range"
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={slider.value}
          aria-label={slider.label}
          onChange={(e) => slider.onChange(parseFloat(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--accent) ${
              ((slider.value - slider.min) / (slider.max - slider.min)) * 100
            }%, var(--track) ${((slider.value - slider.min) / (slider.max - slider.min)) * 100}%)`,
          }}
        />
      )}
      {children && <div className="set-block">{children}</div>}
    </div>
  );
}

function SwitchToggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={`switch ${checked ? "on" : ""}`}
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      aria-label={label}
      type="button"
      disabled={disabled}
    >
      <span />
    </button>
  );
}

function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          className={value === option.value ? "active" : ""}
          onClick={() => onChange(option.value)}
          type="button"
          aria-pressed={value === option.value}
        >
          {option.label}
        </button>
      ))}
    </div>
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
    switchGoogleAccount,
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
  const { canInstall, installed, promptInstall } = useInstallPrompt();
  const [pushServer, setPushServer] = useState<boolean | null>(null);
  const [version, setVersion] = useState("");
  const [simBlocked, setSimBlocked] = useState(() => isSimulateBlocked());
  const [simUnreachable, setSimUnreachable] = useState(() => isSimulateUnreachable());
  const [pushBusy, setPushBusy] = useState(false);
  const [muted, setMuted] = useState<string[]>(() => mutedArtists());
  const [pendingImport, setPendingImport] = useState<LibrarySnapshot | null>(null);
  const [importSettings, setImportSettings] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void pushServerAvailable().then(setPushServer);
  }, []);
  useEffect(() => {
    void installedVersion().then(setVersion);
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
    <div className="view settings-view">
      <header className="settings-head">
        <div className="settings-head-copy">
          <h1>Settings</h1>
          <p>Playback, audio and appearance. Everything lives on this device until you back the library up to the cloud.</p>
        </div>
      </header>

      <Section title="Playback" icon={Play}>
        <Row
          icon={Layers}
          title="Crossfade"
          sub={settings.crossfade === 0 ? "No overlap" : `${settings.crossfade}s of track overlap`}
          right={<span className="set-value">{settings.crossfade === 0 ? "Off" : `${settings.crossfade}s`}</span>}
          slider={{
            value: settings.crossfade,
            min: 0,
            max: 12,
            step: 0.5,
            onChange: (v) => updateSettings({ crossfade: v }),
            label: "Crossfade seconds",
          }}
        />
        <Row
          icon={Zap}
          title="Gapless playback"
          sub="Start the next track with no gap."
          right={
            <SwitchToggle
              label="Gapless playback"
              checked={settings.gapless}
              onChange={(v) => updateSettings({ gapless: v })}
            />
          }
        />
        <Row
          icon={Cloud}
          title="Prefetch next song"
          sub="Warm the next track so it starts at once."
          stack
          right={
            <Seg
              label="Prefetch next song"
              value={settings.prefetch ?? "wifi"}
              onChange={(v) => updateSettings({ prefetch: v })}
              options={[
                { value: "wifi", label: "Wi-Fi only" },
                { value: "always", label: "Always" },
                { value: "off", label: "Off" },
              ]}
            />
          }
        />
        <Row
          icon={FastForward}
          title="Skip silence"
          sub="Skip long silent parts."
          right={
            <SwitchToggle
              label="Skip silence"
              checked={settings.skipSilence}
              onChange={(v) => updateSettings({ skipSilence: v })}
            />
          }
        />
        <BackgroundPlaybackRow />
        <Row
          icon={Gauge}
          title="Playback speed"
          sub="Pitch-preserving"
          right={<span className="set-value">{settings.speed.toFixed(2)}×</span>}
          slider={{
            value: settings.speed,
            min: 0.5,
            max: 2,
            step: 0.05,
            onChange: (v) => updateSettings({ speed: v }),
            label: "Playback speed",
          }}
        />
        <Row
          icon={Repeat}
          title="Repeat"
          sub="Loop the queue or one track"
          stack
          right={
            <Seg
              label="Repeat mode"
              value={settings.repeat}
              onChange={(v) => updateSettings({ repeat: v })}
              options={[
                { value: "off", label: "Off" },
                { value: "all", label: "All" },
                { value: "one", label: "One" },
              ]}
            />
          }
        />
        <Row icon={Moon} title="Sleep timer" sub="Pause automatically">
          <div className="chip-row small">
            {[15, 30, 60].map((m) => (
              <button key={m} className="chip" onClick={() => applySleep(m)}>
                {m}m
              </button>
            ))}
            <button className="chip" onClick={() => applySleep(0, "track")}>
              After track
            </button>
            <button className="chip ghost" onClick={() => applySleep(null)}>
              Off
            </button>
          </div>
        </Row>
      </Section>

      <Section title="Audio" icon={Volume2}>
        <Row
          icon={SlidersHorizontal}
          title="Equalizer"
          sub={
            settings.eqEnabled ? `Active — ${settings.eqPreset} · 10 bands` : "Bypassed · 10 bands"
          }
          stack
          right={
            <div className="row-actions">
              <button className="pill-btn" onClick={() => setEqOpen(true)} type="button">
                Open EQ
              </button>
              <SwitchToggle
                label="Enable equalizer"
                checked={settings.eqEnabled}
                onChange={(v) => updateSettings({ eqEnabled: v })}
              />
            </div>
          }
        />
        <Row icon={Sparkles} title="Quick presets" sub="Tap to apply instantly">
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
        </Row>
        <Row
          icon={Download}
          title="Auto-cache played songs"
          sub="Keep played songs offline."
          right={
            <SwitchToggle
              label="Auto-cache played songs"
              checked={settings.autoCache}
              onChange={(v) => updateSettings({ autoCache: v })}
            />
          }
        />
        <Row
          icon={Smartphone}
          title="Auto-cache on mobile data"
          sub="Also cache on mobile data."
          right={
            <SwitchToggle
              label="Auto-cache on mobile data"
              checked={settings.autoCacheOnMobileData}
              onChange={(v) => updateSettings({ autoCacheOnMobileData: v })}
            />
          }
        />
        <Row
          icon={Database}
          title="Download storage limit"
          sub="Oldest cached songs go first."
          stack
          right={
            <select
              className="set-select"
              value={settings.storageLimitMB == null ? "unlimited" : String(settings.storageLimitMB)}
              aria-label="Download storage limit"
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
          }
        />
        <Row
          icon={Volume2}
          title="Loudness normalization"
          sub="Even out track volumes."
          right={
            <SwitchToggle
              label="Loudness normalization"
              checked={settings.normalize}
              onChange={(v) => updateSettings({ normalize: v })}
            />
          }
        />
        <Row
          icon={Activity}
          title="Audio pipeline"
          sub={<PipelineSummary />}
          right={
            <button className="set-link" onClick={() => setPipelineOpen(true)} type="button">
              Inspect <ChevronRight size={15} />
            </button>
          }
        />
      </Section>

      <Section title="Audio Quality" icon={Wifi}>
        <Row
          icon={Signal}
          title="Current connection"
          sub={`${networkLabel(network)} · ${TIER_LABEL[audioTier]}${network.saveData ? " · Data Saver" : ""}`}
          right={<span className="set-badge">In use</span>}
        />
        <Row
          icon={Wifi}
          title="On Wi-Fi"
          sub="Wi-Fi and Ethernet"
          stack
          right={
            <Seg
              label="Quality on Wi-Fi"
              value={settings.qualityWifi}
              onChange={(v) => updateSettings({ qualityWifi: v })}
              options={QUALITY_CHOICES}
            />
          }
        />
        <Row
          icon={Radio}
          title="On mobile data"
          sub="Cellular networks"
          stack
          right={
            <Seg
              label="Quality on mobile data"
              value={settings.qualityMobile}
              onChange={(v) => updateSettings({ qualityMobile: v })}
              options={QUALITY_CHOICES}
            />
          }
        />
      </Section>

      <Section title="Appearance" icon={Palette}>
        <Row
          icon={Contrast}
          title="Color mode"
          sub="Light, dark or system"
          stack
          right={
            <Seg
              label="Color mode"
              value={settings.theme}
              onChange={(v) => updateSettings({ theme: v })}
              options={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "system", label: "System" },
              ]}
            />
          }
        />
        <Row
          icon={Droplets}
          title="Liquid glass"
          sub={settings.navGlass === 0 ? "Flat, opaque nav bar" : "Blur on the floating nav bar"}
          right={<span className="set-value">{settings.navGlass}%</span>}
          slider={{
            value: settings.navGlass,
            min: 0,
            max: 100,
            step: 1,
            onChange: (v) => updateSettings({ navGlass: v }),
            label: "Liquid glass intensity",
          }}
        />
        <Row
          icon={Sparkles}
          title="Dynamic theming"
          sub="Accent colour from the artwork."
          right={
            <SwitchToggle
              label="Dynamic theming"
              checked={settings.dynamicTheme}
              onChange={(v) => updateSettings({ dynamicTheme: v })}
            />
          }
        />
        <Row
          icon={AudioLines}
          title="Animated canvas"
          sub="Live waveform while playing."
          right={
            <SwitchToggle
              label="Animated canvas"
              checked={settings.animatedCanvas}
              onChange={(v) => updateSettings({ animatedCanvas: v })}
            />
          }
        />
        <Row
          icon={Signal}
          title="Bar visualizer"
          sub="Slim spectrum behind the player bar."
          right={
            <SwitchToggle
              label="Bar visualizer"
              checked={settings.visualizer}
              onChange={(v) => updateSettings({ visualizer: v })}
            />
          }
        />
      </Section>

      <ThemeSection />

      <Section title="Notifications" icon={Bell}>
        <Row
          icon={Bell}
          title="New release alerts"
          sub={
            !pushSupported()
              ? "Push is not supported here."
              : pushPermission() === "denied"
                ? "Blocked in browser settings."
                : pushServer === false
                  ? "Needs the release-alerts function."
                  : pushOptIn()
                    ? "Followed artists' new music."
                    : "Followed artists' new songs."
          }
          right={
            <SwitchToggle
              label="New release alerts"
              checked={pushOptIn() && pushPermission() === "granted" && pushServer !== false}
              disabled={pushBusy || !pushSupported() || pushPermission() === "denied" || pushServer === false}
              onChange={async () => {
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
            />
          }
        />
        {muted.length > 0 && (
          <Row
            icon={BellOff}
            title="Muted artists"
            sub={muted.join(", ")}
            stack
            right={
              <button
                className="pill-btn"
                onClick={() => {
                  for (const a of muted) unmuteArtist(a);
                  setMuted([]);
                }}
                type="button"
              >
                Unmute all
              </button>
            }
          />
        )}
      </Section>

      <Section title="Account" icon={User}>
        {account ? (
          <>
            <Row
              icon={User}
              title={account.name}
              sub={account.email}
              stack
              right={
                <button className="pill-btn" onClick={() => void signOutAccount()} type="button">
                  Sign out
                </button>
              }
            />
            <Row
              icon={Users}
              title="Switch account"
              sub="Sign in with a different Google account."
              right={
                <button className="set-link" onClick={() => void switchGoogleAccount()} type="button">
                  Switch <ChevronRight size={15} />
                </button>
              }
            />
            <p className="set-note">
              Signed in with Google through Supabase. Cloud sync attaches this library to your account, so another
              device signed into the same account can restore it without the sync code.
            </p>
          </>
        ) : (
          <>
            <Row
              icon={LogIn}
              title="Google account"
              sub={authConfigured ? "Attach your backup to your account." : "Supabase is not configured in this build."}
            >
              <button
                className="pill-btn accent set-wide-btn"
                disabled={!authConfigured}
                onClick={() => void signInWithGoogle()}
                type="button"
              >
                <LogIn size={14} /> Continue with Google
              </button>
            </Row>
            <Row icon={KeyRound} title="Redirect URL" sub="Allow-list it in Supabase.">
              <div className="set-inline">
                <code className="sync-code">{redirectUrl()}</code>
                <button
                  className="pill-btn"
                  onClick={() => {
                    void navigator.clipboard?.writeText(redirectUrl()).then(
                      () => toast("Redirect URL copied"),
                      () => toast("Could not copy")
                    );
                  }}
                  type="button"
                >
                  <Copy size={14} /> Copy
                </button>
              </div>
            </Row>
          </>
        )}
        <Row
          icon={User}
          title="Profile settings"
          sub="Display name, avatar and account."
          right={
            <button
              className="set-link"
              onClick={() => window.dispatchEvent(new Event("chaosbit:profile-settings"))}
              type="button"
            >
              Open <ChevronRight size={15} />
            </button>
          }
        />
      </Section>

      <Section title="Cloud sync" icon={Cloud}>
        {cloud.configured ? (
          <>
            <Row
              icon={Cloud}
              title="Sync status"
              sub={
                cloud.busy
                  ? "Syncing…"
                  : cloud.error
                    ? `Sync failed — ${cloud.error}`
                    : cloud.lastSync
                      ? "Library backed up"
                      : "Not synced yet"
              }
              right={<span className={`set-badge ${cloud.error ? "warn" : ""}`}>{cloud.busy ? "Syncing" : cloud.error ? "Failed" : cloud.lastSync ? "Synced" : "Not yet"}</span>}
            >
              <div className="row-actions set-actions">
                <button className="pill-btn accent" disabled={cloud.busy} onClick={() => void syncNow()} type="button">
                  <Upload size={14} /> Sync now
                </button>
                <button
                  className="pill-btn"
                  disabled={cloud.busy}
                  onClick={() => {
                    if (window.confirm("Replace this device's library with the cloud copy?")) void restoreFromCloud();
                  }}
                  type="button"
                >
                  <Download size={14} /> Restore
                </button>
              </div>
            </Row>
            <Row
              icon={Cloud}
              title="Last synced"
              sub={cloud.lastSync ? new Date(cloud.lastSync).toLocaleString() : "Never"}
              right={cloud.error ? <span className="set-badge warn">Error</span> : <span className="set-badge">Local + cloud</span>}
            />
            {remoteSession && (
              <Row
                icon={Cloud}
                title={`Continue “${remoteSession.queue[remoteSession.index]?.title ?? "this song"}”`}
                sub={`At ${Math.floor(remoteSession.positionSeconds / 60)}:${String(Math.floor(remoteSession.positionSeconds % 60)).padStart(2, "0")} from your other phone. Restores paused.`}
                stack
                right={
                  <div className="row-actions">
                    <button className="pill-btn accent" disabled={cloud.busy} onClick={() => void resumeRemoteSession()} type="button">
                      Resume
                    </button>
                    <button className="pill-btn" onClick={dismissRemoteSession} type="button">
                      Dismiss
                    </button>
                  </div>
                }
              />
            )}
            <Row icon={KeyRound} title="Sync code" sub="Keep it private.">
              <div className="set-inline">
                <code className="sync-code">{cloud.syncCode}</code>
                <button
                  className="pill-btn"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(cloud.syncCode)
                      .then(() => toast("Sync code copied"))
                      .catch(() => toast("Could not copy — select the code manually"));
                  }}
                  type="button"
                >
                  <Copy size={14} /> Copy
                </button>
              </div>
            </Row>
            <Row icon={KeyRound} title="Use another code" sub="Paste your other device's code.">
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
            </Row>
          </>
        ) : (
          <Row
            icon={Cloud}
            title="Not configured"
            sub="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect this build to Supabase."
            right={<span className="set-badge">Offline only</span>}
          />
        )}
      </Section>

      <Section title="Scrobbling" icon={Radio}>
        <Row
          icon={Radio}
          title="Last.fm API key"
          sub="Leave blank to disable Last.fm."
        >
          <input
            className="sync-input set-input"
            value={scrobbleCfg.lastfmApiKey ?? ""}
            onChange={(e) => updateScrobble({ lastfmApiKey: e.target.value })}
            placeholder="API key"
            aria-label="Last.fm API key"
          />
        </Row>
        <Row
          icon={KeyRound}
          title="Last.fm API secret"
        >
          <input
            className="sync-input set-input"
            type="password"
            value={scrobbleCfg.lastfmApiSecret ?? ""}
            onChange={(e) => updateScrobble({ lastfmApiSecret: e.target.value })}
            placeholder="API secret"
            aria-label="Last.fm API secret"
          />
        </Row>
        <Row
          icon={KeyRound}
          title="Last.fm session key"
          sub="From the Last.fm auth flow"
        >
          <input
            className="sync-input set-input"
            value={scrobbleCfg.lastfmSessionKey ?? ""}
            onChange={(e) => updateScrobble({ lastfmSessionKey: e.target.value })}
            placeholder="Session key"
            aria-label="Last.fm session key"
          />
        </Row>
        <Row
          icon={Radio}
          title="ListenBrainz token"
          sub="Leave blank to disable ListenBrainz."
        >
          <input
            className="sync-input set-input"
            type="password"
            value={scrobbleCfg.listenbrainzToken ?? ""}
            onChange={(e) => updateScrobble({ listenbrainzToken: e.target.value })}
            placeholder="User token"
            aria-label="ListenBrainz token"
          />
        </Row>
        <Row
          icon={Signal}
          title="Status"
          sub="From your saved keys."
          stack
          right={
            <div className="row-actions">
              <span className={`set-badge ${scrobbleConfigured().lastfm ? "" : "off"}`}>
                Last.fm {scrobbleConfigured().lastfm ? "on" : "off"}
              </span>
              <span className={`set-badge ${scrobbleConfigured().listenbrainz ? "" : "off"}`}>
                ListenBrainz {scrobbleConfigured().listenbrainz ? "on" : "off"}
              </span>
            </div>
          }
        />
      </Section>

      <Section title="Storage" icon={HardDrive}>
        <Row
          icon={Database}
          title="Offline storage used"
          sub={
            Object.values(downloads).reduce((s, d) => s + (d.size || 0), 0) === 0
              ? "Nothing saved yet"
              : `${(Object.values(downloads).reduce((s, d) => s + (d.size || 0), 0) / (1024 * 1024)).toFixed(1)} MB across ${Object.keys(downloads).length} track${Object.keys(downloads).length === 1 ? "" : "s"}`
          }
        />
        <Row
          icon={Trash2}
          title="Offline downloads"
          sub={`${Object.keys(downloads).length} tracks in this browser`}
          stack
          right={
            <button
              className="pill-btn danger"
              onClick={() => {
                Object.keys(downloads).forEach((id) => void removeDownload(id));
              }}
              type="button"
            >
              <Trash2 size={14} /> Remove all
            </button>
          }
        />
        <Row
          icon={Copy}
          title="Duplicates & cleanup"
          sub="Find duplicates and tidy tags."
          right={
            <button className="set-link" onClick={() => navigate({ type: "duplicates" })} type="button">
              Open <ChevronRight size={15} />
            </button>
          }
        />
        <Row
          icon={RotateCcw}
          title="Reset stats"
          sub="Clears history; keeps playlists."
          right={
            <button className="pill-btn" onClick={clearHistory} type="button">
              Reset
            </button>
          }
        />
      </Section>

      <Section title="Backup and Restore" icon={Archive}>
        <Row
          icon={Download}
          title="Back up library to file"
          sub="Likes, playlists and history in one file"
          stack
          right={
            <button className="pill-btn" onClick={() => void exportLibraryFile()} type="button">
              <Download size={14} /> Back up
            </button>
          }
        />
        <Row
          icon={Upload}
          title="Restore library from file"
          sub="Then choose Replace or Merge."
          stack
          right={
            <button className="pill-btn" onClick={() => importInputRef.current?.click()} type="button">
              <Upload size={14} /> Restore
            </button>
          }
        />
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
        />
      </Section>

      <Section title="About" icon={Info}>
        <div className="set-about">
          <img src="/logo.jpg" alt="ChaosBit icon" className="about-logo" />
          <div>
            <strong>ChaosBit</strong>
            <span>{version ? `Version ${version}` : "Version unavailable"}</span>
          </div>
        </div>
        <p className="set-note">
          A cosmic music streaming client with a dual-slot crossfade engine, gapless playback, a ten-band Web Audio
          equalizer, synced lyrics and offline downloads. Audio plays from YouTube. Song names and artwork come from
          the Apple iTunes catalog; lyrics from LRCLIB and Lyrics.ovh. ChaosBit hosts no media files.
        </p>
      </Section>

      <Section title="Stream Health" icon={Activity}>
        <Row
          icon={Activity}
          title="Stream Health"
          sub={isOwner(account) ? "Admin dashboard for hosts." : "Owner account only."}
          right={
            isOwner(account) ? (
              <button className="set-link" onClick={() => navigate({ type: "stream-health" })} type="button">
                Open <ChevronRight size={15} />
              </button>
            ) : (
              <span className="set-badge off">Owner only</span>
            )
          }
        />
        <Row
          icon={Signal}
          title="My Piped server"
          sub="Tried before public servers. Leave it empty to use public servers."
        >
          <MyServerField />
        </Row>
      </Section>

      <Section title="Playback diagnostics (debug)" icon={Bug}>
        <Row
          icon={Bug}
          title="Last resolve"
          sub={(() => {
            const d = getLastResolveDiagnostic();
            if (!d) return "No diagnostic recorded yet";
            return `${d.source} · ${new Date(d.finishedAt).toLocaleTimeString()}`;
          })()}
        >
          <pre className="set-pre">
            {(() => {
              const d = getLastResolveDiagnostic();
              return d ? JSON.stringify(scrubDiagnostic(d), null, 2) : "";
            })()}
          </pre>
          <div className="row-actions set-actions">
            <button
              className="pill-btn"
              onClick={() => {
                const d = getLastResolveDiagnostic();
                if (!d) {
                  toast("No diagnostic to copy");
                  return;
                }
                void navigator.clipboard?.writeText(JSON.stringify(scrubDiagnostic(d), null, 2)).then(
                  () => toast("Diagnostics copied"),
                  () => toast("Could not copy")
                );
              }}
              type="button"
            >
              <Copy size={14} /> Copy diagnostics
            </button>
            <button
              className="pill-btn"
              onClick={async () => {
                const history = scrubDiagnostics(getResolveDiagnosticHistory());
                if (!history.length) {
                  toast("No diagnostic to share");
                  return;
                }
                const versionText = await installedVersion();
                const hostOf = (u?: string) => {
                  try {
                    return u ? new URL(u).host : "";
                  } catch {
                    return u || "";
                  }
                };
                const lines: string[] = [];
                lines.push(`ChaosBit diagnostics — v${versionText} — ${new Date().toLocaleString()}`);
                const ua = navigator.userAgent;
                const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : "Desktop";
                const webview = /wv\)/i.test(ua) || /WebView/i.test(ua) ? "WebView" : "Browser";
                lines.push(`Device: ${os} (${webview}) · Network: ${networkLabel(network)} · Quality: ${TIER_LABEL[audioTier]}`);
                lines.push("");
                history.forEach((d, idx) => {
                  lines.push(
                    `${idx + 1}) ${d.title} — ${d.artist} · ${new Date(d.startedAt).toLocaleTimeString()} · source: ${d.source}${d.videoId ? " · video " + d.videoId : ""}`
                  );
                  if (d.itag || d.mimeType || d.bitrate) {
                    lines.push(
                      `   ${[d.itag ? "itag " + d.itag : "", d.mimeType || "", d.bitrate ? d.bitrate + " kbps" : ""]
                        .filter(Boolean)
                        .join(" · ")}`
                    );
                  }
                  for (const a of d.attempts) {
                    const status = a.ok
                      ? "ok"
                      : `FAILED${a.status ? " " + a.status : ""}${a.category ? " " + a.category : ""}${a.error ? ": " + a.error : ""}`;
                    lines.push(`   ${a.stage} ${hostOf(a.instance)} — ${status}${a.ms ? ` (${a.ms}ms)` : ""}`);
                  }
                  lines.push(`   reason: ${d.reason ?? "unknown"}${d.category ? ` (${d.category})` : ""}`);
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
              type="button"
            >
              <Share2 size={14} /> Export diagnostics
            </button>
          </div>
        </Row>
        {import.meta.env.DEV && (
          <>
            <Row
              icon={Bug}
              title="Simulate blocked servers"
              sub="Dev only. Forces the blocked playback bar without a network."
              right={
                <SwitchToggle
                  label="Simulate blocked servers"
                  checked={simBlocked}
                  onChange={(v) => {
                    setSimBlocked(v);
                    setSimulateBlocked(v);
                  }}
                />
              }
            />
            <Row
              icon={Bug}
              title="Simulate unreachable servers"
              sub="Dev only. Forces the unreachable playback bar without a network."
              right={
                <SwitchToggle
                  label="Simulate unreachable servers"
                  checked={simUnreachable}
                  onChange={(v) => {
                    setSimUnreachable(v);
                    setSimulateUnreachable(v);
                  }}
                />
              }
            />
          </>
        )}
      </Section>

      <Section title="Accessibility" icon={Accessibility}>
        <Row
          icon={Accessibility}
          title="Reduce motion"
          sub="Static visualizer and no scrolling text."
          right={
            <SwitchToggle
              label="Reduce motion"
              checked={settings.reduceMotion}
              onChange={(v) => updateSettings({ reduceMotion: v })}
            />
          }
        />
      </Section>

      <Section title="Install" icon={Smartphone}>
        <Row
          icon={Download}
          title="Install ChaosBit"
          sub={
            installed
              ? "Installed — opens in its own window."
              : canInstall
                ? "Full-screen window, own icon, offline shell."
                : "Use the browser install option."
          }
          stack
          right={
            installed ? (
              <span className="set-badge">Installed</span>
            ) : (
              <button className="pill-btn accent" disabled={!canInstall} onClick={() => void promptInstall()} type="button">
                {canInstall ? "Install app" : "Not offered yet"}
              </button>
            )
          }
        />
        <Row
          icon={Smartphone}
          title="Offline app shell"
          sub="Caches the interface offline."
          right={<span className="set-badge">Service worker</span>}
        />
      </Section>

      <Section title="Shortcuts" icon={Keyboard}>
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
      </Section>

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
    <Row
      icon={Smartphone}
      title="Background playback"
      sub={
        granted
          ? "Keeps playing with the screen off."
          : bgPermission === "denied"
            ? "Notifications are off; Android may stop the song."
            : "Allow notifications to keep music playing."
      }
      right={
        <div className="row-actions">
          {!granted && (
            <button
              className="pill-btn accent"
              onClick={() => {
                void (bgPermission === "denied" ? openBackgroundSettings() : requestBackgroundPermission());
              }}
              type="button"
            >
              {bgPermission === "denied" ? "Open settings" : "Allow"}
            </button>
          )}
          {granted && <span className="set-badge">Allowed</span>}
        </div>
      }
      stack
    />
  );
}
