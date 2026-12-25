import { useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Heart,
  ListMusic,
  SlidersHorizontal,
  Activity,
  Mic2,
  Gauge,
  Moon,
} from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { useI18n } from "../i18n";
import { formatTime } from "../lib/utils";
import { getCustomPipedInstance } from "../lib/streams";
import { Visualizer } from "./Visualizer";
import { AudioPipeline } from "./AudioPipeline";
import { requestMyServerScroll } from "./MyServerField";

export function PlayerBar() {
  const {
    currentTrack,
    toggle,
    next,
    prev,
    seek,
    settings,
    updateSettings,
    toggleLike,
    isLiked,
    setQueueOpen,
    setNowPlayingOpen,
    setEqOpen,
    queue,
    radioSeed,
    stopRadio,
    liked: likedTracks,
    history,
    sleepEndsAt,
    setSleepTimer,
    palette,
    playback,
    retryPlayback,
    navigate,
  } = useApp();
  const snap = usePlayback();
  const { t } = useI18n();
  const [sleepOpen, setSleepOpen] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);

  const duration = snap.duration || currentTrack?.duration || 0;
  const pct = duration ? Math.min(100, (snap.time / duration) * 100) : 0;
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
  const remaining = sleepEndsAt ? Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 60000)) : null;

  return (
    <>
    <footer className={`player-bar ${snap.crossfading ? "is-crossfading" : ""}`}>
      <button className="mini-open-overlay" onClick={() => setNowPlayingOpen(true)} aria-label="Open now playing" />
      {settings.visualizer && snap.playing && <Visualizer className="bar-visualizer" bars={48} />}
      <div className="player-left">
        <button
          className="now-art"
          onClick={() => setNowPlayingOpen(true)}
          aria-label="Open now playing"
          style={{ ["--glow" as string]: palette.accent }}
        >
          {currentTrack?.artwork ? <img src={currentTrack.artwork} alt="" /> : <div className="art-fallback" />}
          <span className="now-art-hint">Expand</span>
        </button>
        <div className="now-text">
          <button className="now-title" onClick={() => setNowPlayingOpen(true)} title={currentTrack?.title}>
            {currentTrack?.title ?? t("player.nothingPlaying")}
          </button>
          <span className="now-artist">{currentTrack?.artist ?? t("player.pickTrack")}</span>
          {playback.state === "loading" && currentTrack && (
            <span className="now-status loading" role="status">
              {playback.message || t("player.loadingFull")}
            </span>
          )}
          {playback.state === "error" && currentTrack && (
            <span className="now-status error" role="alert" title={errorTitle}>
              {errorLabel}
              {showServerAction && (
                <button
                  className="status-retry"
                  onClick={() => {
                    requestMyServerScroll();
                    navigate({ type: "settings" });
                  }}
                >
                  {serverActionLabel}
                </button>
              )}
              <button className="status-retry" onClick={retryPlayback}>
                {t("common.retry")}
              </button>
            </span>
          )}
        </div>
        {currentTrack && (
          <button
            className={`icon-btn ${liked ? "liked" : ""}`}
            onClick={() => toggleLike(currentTrack)}
            aria-label="Like track"
            title="Like (L)"
          >
            <Heart size={17} fill={liked ? "currentColor" : "none"} />
          </button>
        )}
      </div>

      <div className="player-center">
        <div className="transport">
          <button
            className={`icon-btn ${settings.shuffle ? "on" : ""}`}
            onClick={() => updateSettings({ shuffle: !settings.shuffle })}
            aria-label="Shuffle"
            title="Shuffle (S)"
          >
            <Shuffle size={17} />
          </button>
          <button className="icon-btn" onClick={prev} aria-label="Previous" title="Previous (Shift+←)">
            <SkipBack size={19} fill="currentColor" />
          </button>
          <button className="play-btn" onClick={toggle} aria-label={snap.playing ? "Pause" : "Play"} title="Play/Pause (Space)">
            {snap.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button className="icon-btn" onClick={next} aria-label="Next" title="Next (Shift+→)">
            <SkipForward size={19} fill="currentColor" />
          </button>
          <button
            className={`icon-btn ${settings.repeat !== "off" ? "on" : ""}`}
            onClick={() =>
              updateSettings({
                repeat: settings.repeat === "off" ? "all" : settings.repeat === "all" ? "one" : "off",
              })
            }
            aria-label="Repeat"
            title={`Repeat: ${settings.repeat}`}
          >
            {settings.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>
        <div className="progress-row">
          <span className="time">{formatTime(snap.time)}</span>
          <input
            className="range progress"
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(snap.time, duration || 1)}
            onChange={(e) => seek(parseFloat(e.target.value))}
            aria-label="Seek"
            style={{ background: `linear-gradient(to right, var(--progress) ${pct}%, var(--track) ${pct}%)` }}
          />
          <span className="time">{formatTime(duration)}</span>
        </div>
        <div className="center-badges">
          {settings.crossfade > 0 && <span className="badge">Crossfade {settings.crossfade}s</span>}
          {settings.speed !== 1 && <span className="badge">{settings.speed.toFixed(2)}×</span>}
          {settings.eqEnabled && <span className="badge">EQ</span>}
          {snap.crossfading && <span className="badge live">crossfading…</span>}
          {settings.gapless && <span className="badge ghost">gapless</span>}
          {radioSeed && (
            <button className="badge radio-badge" onClick={stopRadio} aria-label="Stop radio">
              Radio · {(likedTracks.length > 0 || history.length > 0) ? `from ${radioSeed.title}` : radioSeed.artist} ✕
            </button>
          )}
        </div>
      </div>

      <div className="player-right">
        <button className="icon-btn" onClick={() => setEqOpen(true)} aria-label="Equalizer" title="Equalizer">
          <SlidersHorizontal size={17} />
        </button>
        <button className="icon-btn" onClick={() => setPipelineOpen(true)} aria-label="Audio pipeline" title="Audio pipeline">
          <Activity size={17} />
        </button>
        <button className="icon-btn" onClick={() => setNowPlayingOpen(true)} aria-label="Lyrics" title="Lyrics & now playing">
          <Mic2 size={17} />
        </button>
        <button className="icon-btn queue-btn" onClick={() => setQueueOpen(true)} aria-label="Queue" title={`Queue (${queue.length})`}>
          <ListMusic size={18} />
          {queue.length > 0 && <span className="queue-count">{queue.length}</span>}
        </button>
        <div className="menu-anchor">
          <button
            className={`icon-btn ${sleepEndsAt ? "on" : ""}`}
            onClick={() => setSleepOpen((s) => !s)}
            aria-label="Sleep timer"
            title={remaining ? `Sleep in ${remaining}m` : "Sleep timer"}
          >
            <Moon size={17} />
          </button>
          {sleepOpen && (
            <>
              <div className="menu-backdrop" onClick={() => setSleepOpen(false)} />
              <div className="popover sleep-pop">
                <span className="popover-label">Sleep timer</span>
                <span className="popover-note">Volume fades out over the last 10 seconds.</span>
                {[15, 30, 45, 60].map((m) => (
                  <button key={m} onClick={() => { setSleepTimer(m); setSleepOpen(false); }}>
                    <Moon size={14} /> In {m} minutes
                  </button>
                ))}
                <button onClick={() => { setSleepTimer(0, "track"); setSleepOpen(false); }}>
                  <Moon size={14} /> After this track
                </button>
                <div className="popover-sep" />
                <button onClick={() => { setSleepTimer(null); setSleepOpen(false); }}>Turn off</button>
              </div>
            </>
          )}
        </div>
        <button
          className="icon-btn"
          onClick={() => setNowPlayingOpen(true)}
          aria-label="Playback speed"
          title={`Speed ${settings.speed}×`}
        >
          <Gauge size={17} />
        </button>
        <div className="volume">
          <button
            className="icon-btn"
            onClick={() => updateSettings({ muted: !settings.muted })}
            aria-label="Mute"
            title="Mute (M)"
          >
            {settings.muted || settings.volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <input
            className="range volume-range"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={settings.muted ? 0 : settings.volume}
            onChange={(e) => updateSettings({ volume: parseFloat(e.target.value), muted: false })}
            aria-label="Volume"
            style={{
              background: `linear-gradient(to right, var(--progress) ${(settings.muted ? 0 : settings.volume) * 100}%, var(--track) ${(settings.muted ? 0 : settings.volume) * 100}%)`,
            }}
          />
        </div>
        <button
          className="play-btn mini-play"
          onClick={toggle}
          aria-label={snap.playing ? "Pause" : "Play"}
          title="Play/Pause"
        >
          {snap.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>
      </div>
    </footer>
    {pipelineOpen && <AudioPipeline onClose={() => setPipelineOpen(false)} />}
    </>
  );
}

