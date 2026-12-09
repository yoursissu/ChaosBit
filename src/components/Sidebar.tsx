import { useEffect, useRef, useState } from "react";
import {
  Home,
  Search,
  Compass,
  Library,
  Heart,
  Music2,
  Play,
  Repeat,
  Repeat1,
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
  } = useApp();
  const snap = usePlayback();
  const { t } = useI18n();
  const [docked, setDocked] = useState(false);

  useEffect(() => {
    let lastTop: number | null = null;
    let run = 0;
    let hideTimer = 0;

    const scrollTopOf = (target: EventTarget | null): number => {
      if (target === document || target === window) return window.scrollY;
      if (target instanceof Element) return target.scrollTop;
      return 0;
    };

    const onScroll = (event: Event) => {
      const top = scrollTopOf(event.target);
      if (lastTop === null) {
        lastTop = top;
        return;
      }
      const delta = top - lastTop;
      lastTop = top;
      if (delta === 0) return;

      if ((run > 0 && delta < 0) || (run < 0 && delta > 0)) run = 0;
      run += delta;
      if (Math.abs(run) < 10) return;

      const up = run < 0;
      run = 0;
      if (up) {
        setDocked(true);
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => setDocked(false), 1500);
      } else {
        setDocked(false);
        window.clearTimeout(hideTimer);
      }
    };

    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.clearTimeout(hideTimer);
    };
  }, []);

  const liked = currentTrack ? isLiked(currentTrack) : false;
  const repeat = settings.repeat;
  const cycleRepeat = () => {
    updateSettings({ repeat: repeat === "off" ? "all" : repeat === "all" ? "one" : "off" });
  };

  return (
    <nav className={`mobile-nav ${docked ? "is-docked" : ""}`} aria-label="Navigation">
      {NAV.map((item) => (
        <button
          key={item.type}
          className={view.type === item.type ? "active" : ""}
          onClick={() => navigate({ type: item.type })}
        >
          <item.icon size={20} />
          <span>{t(item.key)}</span>
        </button>
      ))}

      <div className="mobile-nav-docked" aria-hidden={!docked}>
        <button className="sm-home" onClick={() => navigate({ type: "home" })} aria-label="Home">
          <Home size={18} />
        </button>

        <div className="scroll-mini">
          <button
            className="sm-track"
            onClick={() => setNowPlayingOpen(true)}
            aria-label={currentTrack ? `Open now playing: ${currentTrack.title}` : "Open now playing"}
          >
            <span className="sm-art">
              {currentTrack?.artwork ? <img src={currentTrack.artwork} alt="" /> : <Music2 size={16} />}
            </span>
            <span className="sm-text">
              <span className="sm-title">{currentTrack?.title ?? "Nothing playing"}</span>
              <span className="sm-artist">{currentTrack?.artist ?? "Pick a track to start"}</span>
            </span>
          </button>

          {currentTrack ? (
            <>
              <button
                className={`sm-icon sm-like ${liked ? "liked" : ""}`}
                onClick={() => toggleLike(currentTrack)}
                aria-label={liked ? "Unlike track" : "Like track"}
                aria-pressed={liked}
              >
                <Heart size={18} fill={liked ? "currentColor" : "none"} />
              </button>
              <button
                className={`sm-icon sm-repeat ${repeat !== "off" ? "on" : ""}`}
                onClick={cycleRepeat}
                aria-label={`Repeat: ${repeat}`}
                title={`Repeat: ${repeat}`}
              >
                {repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
              </button>
            </>
          ) : (
            <button
              className="sm-icon sm-play"
              onClick={toggle}
              aria-label={snap.playing ? "Pause" : "Play"}
            >
              <Play size={18} fill="currentColor" />
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
