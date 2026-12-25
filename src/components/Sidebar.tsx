import { useEffect, useRef, useState } from "react";
import {
  Home,
  Search,
  Compass,
  Library,
  Heart,
  Music2,
  Play,
  Pause,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Maximize2,
  SlidersHorizontal,
  Mic2,
  Gauge,
  Volume2,
  VolumeX,
  X,
  CloudDownload,
  Activity,
  FolderOpen,
  Plus,
  Settings as SettingsIcon,
  Moon,
  ListMusic,
  Download,
} from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { useI18n } from "../i18n";
import { useInstallPrompt } from "../lib/install";
import { Wordmark } from "./Logo";
import { Visualizer } from "./Visualizer";
import { AudioPipeline } from "./AudioPipeline";
import { getCustomPipedInstance } from "../lib/streams";
import { requestMyServerScroll } from "./MyServerField";

const NAV = [
  { type: "home" as const, key: "nav.home", icon: Home },
  { type: "search" as const, key: "nav.search", icon: Search },
  { type: "explore" as const, key: "nav.explore", icon: Compass },
  { type: "library" as const, key: "nav.library", icon: Library },
];

export function Sidebar() {
  const {
    view,
    navigate,
    playlists,
    liked,
    downloads,
    localTracks,
    createPlaylist,
    importFiles,
    setSleepTimer,
    sleepEndsAt,
    deletePlaylist,
  } = useApp();
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const { canInstall, installed, promptInstall } = useInstallPrompt();

  const submit = () => {
    if (name.trim()) createPlaylist(name.trim());
    setName("");
    setCreating(false);
  };

  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate({ type: "home" })}>
        <Wordmark />
      </button>

      <nav className="nav">
        {NAV.map((item) => (
          <button
            key={item.type}
            className={`nav-item ${
              view.type === item.type && !(item.type === "library" && view.query === "local") ? "active" : ""
            }`}
            onClick={() => navigate({ type: item.type })}
          >
            <item.icon size={18} />
            <span>{t(item.key)}</span>
          </button>
        ))}
      </nav>

      <div className="side-block">
        <span className="side-label">Library</span>
        <button
          className={`nav-item ${view.type === "liked" ? "active" : ""}`}
          onClick={() => navigate({ type: "liked" })}
        >
          <Heart size={17} />
          <span>{t("nav.likedSongs")}</span>
          <em>{liked.length}</em>
        </button>
        <button
          className={`nav-item ${view.type === "downloads" ? "active" : ""}`}
          onClick={() => navigate({ type: "downloads" })}
        >
          <CloudDownload size={17} />
          <span>{t("nav.offline")}</span>
          <em>{Object.keys(downloads).length}</em>
        </button>
        <button
          className={`nav-item ${view.type === "library" && view.query === "local" ? "active" : ""}`}
          onClick={() => navigate({ type: "library", query: "local" })}
        >
          <FolderOpen size={17} />
          <span>{t("nav.localFiles")}</span>
          <em>{localTracks.length}</em>
        </button>
        <button
          className={`nav-item ${view.type === "stats" ? "active" : ""}`}
          onClick={() => navigate({ type: "stats" })}
        >
          <Activity size={17} />
          <span>{t("nav.stats")}</span>
        </button>
      </div>

      <div className="side-block playlists">
        <span className="side-label">
          Playlists
          <button className="mini-btn" onClick={() => setCreating((c) => !c)} title="New playlist" aria-label="New playlist">
            <Plus size={15} />
          </button>
        </span>
        {creating && (
          <div className="create-row">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
                if (e.key === "Escape") {
                  setCreating(false);
                  setName("");
                }
              }}
              onBlur={submit}
              placeholder="Playlist name"
              aria-label="Playlist name"
            />
          </div>
        )}
        <div className="playlist-scroll">
          {playlists.length === 0 && !creating && <p className="side-hint">No playlists yet — create one below.</p>}
          {playlists.map((pl) => {
            const art = pl.cover ?? pl.tracks[0]?.artwork;
            return (
            <div key={pl.id} className="playlist-row">
              <button
                className={`nav-item ${view.type === "playlist" && view.id === pl.id ? "active" : ""}`}
                onClick={() => navigate({ type: "playlist", id: pl.id, title: pl.name })}
              >
                <span className="pl-art">
                  {art ? <img src={art} alt="" loading="lazy" /> : <ListMusic size={13} />}
                </span>
                <span>{pl.name}</span>
                <em>{pl.tracks.length}</em>
              </button>
              <button
                className="playlist-del"
                title="Delete playlist"
                aria-label={`Delete ${pl.name}`}
                onClick={() => {
                  if (confirm(`Delete playlist “${pl.name}”?`)) deletePlaylist(pl.id);
                }}
              >
                ×
              </button>
            </div>
            );
          })}
        </div>
      </div>

      <div className="side-footer">
        {canInstall && !installed && (
          <button className="install-btn" onClick={() => void promptInstall()}>
            <Download size={16} />
            <span>Install ChaosBit</span>
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) importFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button className="nav-item" onClick={() => fileRef.current?.click()}>
          <FolderOpen size={17} />
          <span>Import local music</span>
        </button>
        <button className="nav-item" onClick={() => (sleepEndsAt ? setSleepTimer(null) : setSleepTimer(30))}>
          <Moon size={17} />
          <span>{sleepEndsAt ? "Cancel sleep timer" : "Sleep timer 30m"}</span>
        </button>
        <button className={`nav-item ${view.type === "settings" ? "active" : ""}`} onClick={() => navigate({ type: "settings" })}>
          <SettingsIcon size={17} />
          <span>{t("nav.settings")}</span>
        </button>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const {
    view,
    navigate,
    currentTrack,
    toggleLike,
    isLiked,
    settings,
    updateSettings,
    setNowPlayingOpen,
    toggle,
    next,
    prev,
    seek,
    setQueueOpen,
    setEqOpen,
    setSleepTimer,
    sleepEndsAt,
    queue,
    radioSeed,
    stopRadio,
    playback,
    retryPlayback,
  } = useApp();
  const snap = usePlayback();
  const { t } = useI18n();

  const [docked, setDocked] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const idle = useRef<number | null>(null);
  const lastTop = useRef(0);

  // The nav docks while the page scrolls down. It returns to the full four
  // tabs as soon as scrolling stops, or at once when the user scrolls up.
  useEffect(() => {
    const onScroll = (event: Event) => {
      const el = event.target as HTMLElement | null;
      if (!el || !el.classList || !el.classList.contains("view-scroll")) return;
      const top = el.scrollTop;
      const down = top > lastTop.current;
      lastTop.current = top;
      if (idle.current) window.clearTimeout(idle.current);
      if (top < 12 || !down) {
        setDocked(false);
        return;
      }
      setDocked(true);
      idle.current = window.setTimeout(() => setDocked(false), 1500);
    };
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      if (idle.current) window.clearTimeout(idle.current);
    };
  }, []);

  useEffect(() => {
    lastTop.current = 0;
    setDocked(false);
    setMoreOpen(false);
  }, [view.type]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const liked = currentTrack ? isLiked(currentTrack) : false;
  const ownServer = !!getCustomPipedInstance();
  const isBlocked = playback.reason === "blocked";
  const isUnreachable = playback.reason === "unreachable";
  const showServerAction = isBlocked || isUnreachable;
  const errorLabel = isBlocked
    ? ownServer
      ? t("player.error.ownServerBlocked")
      : t("player.error.blocked")
    : isUnreachable
      ? ownServer
        ? t("player.error.ownServerUnreachable")
        : t("player.error.unreachable")
      : t("player.error.generic");
  const serverActionLabel = ownServer ? t("player.action.checkServer") : t("player.action.addServer");
  const serverCounts = showServerAction
    ? `${playback.serversTried ?? 0} ${t("player.serversTried")} · ${playback.serversBlocked ?? 0} ${t("player.serversBlocked")}`
    : "";
  const errorTitle = showServerAction ? `${errorLabel} · ${serverCounts}` : playback.message ?? undefined;
  const repeat = settings.repeat;
  const cycleRepeat = () => {
    updateSettings({ repeat: repeat === "off" ? "all" : repeat === "all" ? "one" : "off" });
  };
  const duration = snap.duration || currentTrack?.duration || 0;
  const pct = duration ? Math.min(100, (snap.time / duration) * 100) : 0;
  const remaining = sleepEndsAt ? Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 60000)) : null;
  const flags: string[] = [];
  if (settings.crossfade > 0) flags.push(`CF ${settings.crossfade}s`);
  if (settings.speed !== 1) flags.push(`${settings.speed.toFixed(2)}×`);
  if (settings.eqEnabled) flags.push("EQ");
  if (snap.crossfading) flags.push("Crossfading");
  if (settings.gapless) flags.push("Gapless");
  if (radioSeed) flags.push("Radio");
  const closeThen = (action: () => void) => () => {
    setMoreOpen(false);
    action();
  };

  return (
    <>
      <nav className={`mobile-nav ${docked ? "is-docked" : ""}`} aria-label="Navigation">
        {NAV.map((item) => (
          <button
            key={item.type}
            className={`nav-${item.type} ${view.type === item.type ? "active" : ""}`}
            onClick={() => navigate({ type: item.type })}
            aria-label={t(item.key)}
            aria-current={view.type === item.type ? "page" : undefined}
          >
            <item.icon size={20} />
            <span>{t(item.key)}</span>
          </button>
        ))}
      </nav>

      {/* The glass mini player keeps its place above the nav bar. */}
      {currentTrack && (
        <div
          className={`scroll-mini-wrap is-visible ${docked ? "is-docked" : ""} ${moreOpen ? "is-open" : ""}`}
          role="region"
          aria-label="Mini player"
        >
          {settings.visualizer && snap.playing && <Visualizer className="sm-viz" bars={24} />}

          <div className="scroll-mini">
            <button
              className="sm-track"
              onClick={() => setNowPlayingOpen(true)}
              aria-label={`Open now playing: ${currentTrack.title}`}
            >
              <span className="sm-art">
                {currentTrack.artwork ? <img src={currentTrack.artwork} alt="" /> : <Music2 size={15} />}
                <span className="sm-expand" aria-hidden="true">
                  <Maximize2 size={8} />
                </span>
              </span>
              <span className="sm-text">
                <span className="sm-title">{currentTrack.title}</span>
                {playback.state !== "error" && <span className="sm-artist">{currentTrack.artist}</span>}
                {playback.state === "loading" && (
                  <span className="sm-status loading" role="status">
                    {playback.message || "Loading…"}
                  </span>
                )}
                {playback.state === "error" && (
                  <span className="sm-status error" role="alert" title={errorTitle}>
                    {errorLabel}
                    {showServerAction && (
                      <button
                        className="sm-retry"
                        onClick={(event) => {
                          event.stopPropagation();
                          requestMyServerScroll();
                          navigate({ type: "settings" });
                        }}
                      >
                        {serverActionLabel}
                      </button>
                    )}
                    <button
                      className="sm-retry"
                      onClick={(event) => {
                        event.stopPropagation();
                        retryPlayback();
                      }}
                    >
                      {t("common.retry")}
                    </button>
                  </span>
                )}
                {flags.length > 0 && playback.state === "playing" && (
                  <span className="sm-flags">{flags.join(" · ")}</span>
                )}
              </span>
            </button>

            <div className="sm-controls">
              <button
                className={`sm-icon sm-like ${liked ? "liked" : ""}`}
                onClick={() => toggleLike(currentTrack)}
                aria-label={liked ? "Unlike track" : "Like track"}
                aria-pressed={liked}
              >
                <Heart size={17} fill={liked ? "currentColor" : "none"} />
              </button>
              <button className="sm-icon sm-prev" onClick={prev} aria-label="Previous">
                <SkipBack size={17} fill="currentColor" />
              </button>
              <button
                className="sm-icon sm-play"
                onClick={toggle}
                aria-label={snap.playing ? "Pause" : "Play"}
              >
                {snap.playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              </button>
              <button className="sm-icon sm-next" onClick={next} aria-label="Next">
                <SkipForward size={17} fill="currentColor" />
              </button>
              <button
                className="sm-icon sm-queue"
                onClick={() => setQueueOpen(true)}
                aria-label={`Queue, ${queue.length} songs`}
              >
                <ListMusic size={17} />
                {queue.length > 0 && <span className="queue-count">{queue.length}</span>}
              </button>
              <button
                className={`sm-icon sm-more-btn ${moreOpen ? "on" : ""}`}
                onClick={() => setMoreOpen((open) => !open)}
                aria-label="More player controls"
                aria-expanded={moreOpen}
              >
                <SlidersHorizontal size={17} />
              </button>
            </div>

            {duration > 0 && (
              <input
                className="sm-seek"
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={Math.min(snap.time, duration)}
                onChange={(event) => seek(parseFloat(event.target.value))}
                aria-label="Seek"
                style={{
                  background: `linear-gradient(to right, var(--accent) ${pct}%, var(--track) ${pct}%)`,
                }}
              />
            )}
          </div>

          {moreOpen && (
            <>
              <button className="sm-more-backdrop" onClick={() => setMoreOpen(false)} aria-label="Close controls" />
              <div className="sm-more" role="dialog" aria-label="Mini player controls">
                <div className="sm-more-head">
                  <span>More controls</span>
                  <button onClick={() => setMoreOpen(false)} aria-label="Close">
                    <X size={15} />
                  </button>
                </div>

                {(settings.crossfade > 0 ||
                  settings.speed !== 1 ||
                  settings.eqEnabled ||
                  snap.crossfading ||
                  settings.gapless ||
                  radioSeed) && (
                  <div className="sm-more-badges">
                    {settings.crossfade > 0 && <span className="badge">Crossfade {settings.crossfade}s</span>}
                    {settings.speed !== 1 && <span className="badge">{settings.speed.toFixed(2)}×</span>}
                    {settings.eqEnabled && <span className="badge">EQ</span>}
                    {snap.crossfading && <span className="badge live">crossfading…</span>}
                    {settings.gapless && <span className="badge ghost">gapless</span>}
                    {radioSeed && (
                      <button className="badge radio-badge" onClick={closeThen(stopRadio)} aria-label="Stop radio">
                        Radio ✕
                      </button>
                    )}
                  </div>
                )}

                <div className="sm-more-grid">
                  <button
                    className={settings.shuffle ? "on" : ""}
                    onClick={() => updateSettings({ shuffle: !settings.shuffle })}
                    aria-pressed={settings.shuffle}
                  >
                    <Shuffle size={15} />
                    Shuffle
                  </button>
                  <button className={repeat !== "off" ? "on" : ""} onClick={cycleRepeat}>
                    {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
                    Repeat {repeat === "off" ? "off" : repeat}
                  </button>
                  <button onClick={closeThen(() => setQueueOpen(true))}>
                    <ListMusic size={15} />
                    Queue {queue.length}
                  </button>
                  <button onClick={closeThen(() => setNowPlayingOpen(true))}>
                    <Mic2 size={15} />
                    Lyrics
                  </button>
                  <button onClick={closeThen(() => setEqOpen(true))}>
                    <SlidersHorizontal size={15} />
                    Equalizer
                  </button>
                  <button onClick={closeThen(() => setPipelineOpen(true))}>
                    <Activity size={15} />
                    Pipeline
                  </button>
                </div>

                <div className="sm-more-row">
                  <span>Sleep</span>
                  {[15, 30, 60].map((minutes) => (
                    <button key={minutes} onClick={closeThen(() => setSleepTimer(minutes))}>
                      {minutes}m
                    </button>
                  ))}
                  <button onClick={closeThen(() => setSleepTimer(0, "track"))}>Track</button>
                  <button className={sleepEndsAt ? "on" : ""} onClick={closeThen(() => setSleepTimer(null))}>
                    {remaining ? `Off · ${remaining}m` : "Off"}
                  </button>
                </div>

                <div className="sm-more-row">
                  <span>Speed</span>
                  {[0.75, 1, 1.25, 1.5].map((rate) => (
                    <button
                      key={rate}
                      className={settings.speed === rate ? "on" : ""}
                      onClick={() => updateSettings({ speed: rate })}
                    >
                      {rate}×
                    </button>
                  ))}
                </div>

                <div className="sm-more-row sm-more-volume">
                  <span>Volume</span>
                  <button
                    className={settings.muted ? "on" : ""}
                    onClick={() => updateSettings({ muted: !settings.muted })}
                    aria-label="Mute"
                  >
                    {settings.muted || settings.volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                  <input
                    className="range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={settings.muted ? 0 : settings.volume}
                    onChange={(event) => updateSettings({ volume: parseFloat(event.target.value), muted: false })}
                    aria-label="Volume"
                  />
                </div>

                <button className="sm-more-expand" onClick={closeThen(() => setNowPlayingOpen(true))}>
                  <Gauge size={14} />
                  Open Now Playing for all controls
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {pipelineOpen && <AudioPipeline onClose={() => setPipelineOpen(false)} />}
    </>
  );
}
