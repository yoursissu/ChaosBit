import { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Music,
  ChevronRight,
  Volume2,
  ListMusic,
  Cast,
  MoreHorizontal,
  X,
  Share2,
  Plus,
  Radio,
  Download,
  Disc3,
  UserRound,
  Info,
  Timer,
  SlidersHorizontal,
  Trash2,
  Minus,
} from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { fetchLyrics, activeLyricIndex, offsetLines, type LyricsResult } from "../lib/lyrics";
import { formatTime } from "../lib/utils";
import { primaryArtist, trackCredits } from "../lib/artists";
import { AudioPipeline } from "./AudioPipeline";
import { OutputSheet } from "./OutputSheet";

const NO_LYRICS = "Lyrics not available for this song";

function formatOffset(value: number): string {
  if (!value) return "0.0 s";
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)} s`;
}

export function NowPlaying() {
  const {
    currentTrack,
    nowPlayingOpen,
    setNowPlayingOpen,
    toggle,
    next,
    prev,
    seek,
    settings,
    updateSettings,
    toggleLike,
    isLiked,
    contextLabel,
    toast,
    setQueueOpen,
    navigate,
    playNext,
    addToQueue,
    startRadio,
    stopRadio,
    radioSeed,
    queue,
    createPlaylist,
    liked: likedTracks,
    history,
    downloads,
    downloadTrack,
    removeDownload,
    sleepEndsAt,
    sleepMode,
    setSleepTimer,
    lyricsOffsetFor,
    setLyricsOffset,
  } = useApp();
  const snap = usePlayback();
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsState, setLyricsState] = useState<"idle" | "loading" | "none">("idle");
  const [showLyrics, setShowLyrics] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showOutput, setShowOutput] = useState(false);
  const [showSleep, setShowSleep] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [, setClock] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!currentTrack) return;
    let cancelled = false;
    setLyrics(null);
    setLyricsState("loading");
    fetchLyrics(currentTrack, isLiked(currentTrack))
      .then((result) => {
        if (cancelled) return;
        setLyrics(result);
        setLyricsState(result ? "idle" : "none");
      })
      .catch(() => {
        if (!cancelled) setLyricsState("none");
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  // Keep the sleep countdown ticking.
  useEffect(() => {
    if (!sleepEndsAt) return;
    const id = window.setInterval(() => setClock((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt]);

  const offset = currentTrack ? lyricsOffsetFor(currentTrack.id) : 0;
  const synced = Boolean(lyrics?.synced);
  const lines = useMemo(() => {
    if (!lyrics) return null;
    return synced ? offsetLines(lyrics.lines, offset) : lyrics.lines;
  }, [lyrics, synced, offset]);

  const active = useMemo(
    () => (synced && lines ? activeLyricIndex(lines, snap.time) : -1),
    [synced, lines, snap.time]
  );

  useEffect(() => {
    const box = scroller.current;
    if (!box || active < 0) return;
    const el = box.querySelector<HTMLElement>(`[data-line="${active}"]`);
    if (!el) return;
    const boxRect = box.getBoundingClientRect();
    const lineRect = el.getBoundingClientRect();
    const delta = lineRect.top + lineRect.height / 2 - (boxRect.top + box.clientHeight / 2);
    box.scrollTo({ top: Math.max(0, box.scrollTop + delta), behavior: "smooth" });
  }, [active]);

  if (!nowPlayingOpen || !currentTrack) return null;

  const duration = snap.duration || currentTrack.duration || 0;
  const pct = duration ? Math.min(100, (snap.time / duration) * 100) : 0;
  const liked = isLiked(currentTrack);
  const offline = !!downloads[currentTrack.id];
  const highlight = lyrics?.highlight ?? null;

  const previewLine = (() => {
    if (lyricsState === "loading") return "Loading lyrics…";
    if (lyricsState === "none" || !lines?.length) return NO_LYRICS;
    if (!synced) return "Plain lyrics — tap to read";
    if (active >= 0) return lines[active].text;
    return lines[0].text;
  })();

  const close = () => setNowPlayingOpen(false);

  const sleepRemaining = sleepEndsAt ? Math.max(0, Math.round((sleepEndsAt - Date.now()) / 1000)) : null;
  const sleepActive = Boolean(sleepEndsAt) || (sleepMode === "track" && !sleepEndsAt);

  const share = async () => {
    const text = `${currentTrack.title} — ${currentTrack.artist}`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        toast("Copied to clipboard");
      }
    } catch {
      toast("Could not share this track");
    }
    setShowMore(false);
  };

  return (
    <div
      className="np-overlay"
      onTouchStart={(e) => { touchStartY.current = e.touches[0]?.clientY ?? null; }}
      onTouchEnd={(e) => {
        const start = touchStartY.current;
        const end = e.changedTouches[0]?.clientY ?? null;
        if (start !== null && end !== null && end - start > 100) {
          if (showLyrics || showMore || showOutput || showSleep || showInfo) {
            setShowLyrics(false); setShowMore(false); setShowOutput(false); setShowSleep(false); setShowInfo(false);
          } else {
            close();
          }
        }
        touchStartY.current = null;
      }}
    >
      <div className="np-bg" style={{ backgroundImage: `url(${currentTrack.artwork || ""})` }} />
      <div className="np-scrim" />

      <button className="np-handle" onClick={close} aria-label="Close now playing" />

      <div className="np-source">Playing from {contextLabel || "ChaosBit"}</div>
      {radioSeed && (
        <button className="np-radio-indicator" onClick={stopRadio} aria-label="Stop radio">
          Radio · {(likedTracks.length > 0 || history.length > 0) ? `from ${radioSeed.title}` : radioSeed.artist}
        </button>
      )}

      <div className="np-art-wrap">
        <div className="np-art">
          {currentTrack.artwork ? <img src={currentTrack.artwork} alt={`${currentTrack.album} artwork`} /> : <div className="art-fallback" />}
        </div>
      </div>

      <div className="np-meta-row">
        <div className="np-meta-text">
          <h1>{currentTrack.title}</h1>
          <span className="np-artist-link artist-credit">
            {trackCredits(currentTrack).map((artist, ai) => (
              <span key={artist.name}>
                {ai > 0 && ", "}
                <button
                  onClick={() =>
                    navigate({ type: "artist", title: artist.name, query: artist.name, id: artist.id })
                  }
                >
                  {artist.name}
                </button>
              </span>
            ))}
          </span>
        </div>
        <div className="np-meta-actions">
          <button className={`np-circle-btn ${liked ? "active" : ""}`} onClick={() => toggleLike(currentTrack)} aria-label="Like">
            <Heart size={18} fill={liked ? "currentColor" : "none"} />
          </button>
          <button className="np-circle-btn" onClick={() => setShowMore(true)} aria-label="More">
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>

      <button className="np-lyrics-preview" onClick={() => setShowLyrics(true)}>
        <Music size={14} />
        <span>{previewLine}</span>
        <ChevronRight size={14} />
      </button>

      <div className="np-progress">
        <div className="np-progress-bar">
          <input
            className="range progress"
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(snap.time, duration || 1)}
            onChange={(e) => seek(parseFloat(e.target.value))}
            aria-label="Seek"
            style={{ background: `linear-gradient(to right, var(--accent) ${pct}%, rgba(255,255,255,0.18) ${pct}%)` }}
          />
          {highlight !== null && duration > 0 && (
            <button
              className="np-highlight"
              style={{ left: `${Math.min(100, (highlight / duration) * 100)}%` }}
              onClick={() => seek(highlight)}
              aria-label={`Jump to Best Part at ${formatTime(highlight)}`}
              title={`Best Part · ${formatTime(highlight)}`}
            >
              <span />
            </button>
          )}
        </div>
        <div className="np-times">
          <span>{formatTime(snap.time)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="np-transport">
        <button className="np-skip grey" onClick={prev} aria-label="Previous">
          <SkipBack size={26} fill="currentColor" />
        </button>
        <button className="np-play" onClick={toggle} aria-label={snap.playing ? "Pause" : "Play"}>
          {snap.playing ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" />}
        </button>
        <button className="np-skip white" onClick={next} aria-label="Next">
          <SkipForward size={26} fill="currentColor" />
        </button>
      </div>

      <div className="np-volume">
        <Volume2 size={16} />
        <input
          className="range"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={settings.muted ? 0 : settings.volume}
          onChange={(e) => updateSettings({ volume: parseFloat(e.target.value), muted: false })}
          aria-label="Volume"
          style={{ background: `linear-gradient(to right, var(--accent) ${(settings.muted ? 0 : settings.volume) * 100}%, rgba(255,255,255,0.18) ${(settings.muted ? 0 : settings.volume) * 100}%)` }}
        />
        <Volume2 size={16} />
      </div>

      {sleepActive && (
        <div className="np-sleep-chip">
          <Timer size={14} />
          <span>
            {sleepRemaining !== null
              ? `Sleep timer · ${Math.floor(sleepRemaining / 60)}:${String(sleepRemaining % 60).padStart(2, "0")} left`
              : "Sleep timer · ends after this song"}
          </span>
          <button onClick={() => setSleepTimer(null)} aria-label="Cancel sleep timer">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="np-bottombar">
        <button className={`np-bottom-btn ${sleepActive ? "on" : ""}`} onClick={() => setShowSleep(true)} aria-label="Sleep timer">
          <Timer size={20} />
        </button>
        <button className="np-device-pill" onClick={() => setShowOutput(true)}>
          <Cast size={16} />
          <span>Audio output</span>
        </button>
        <button className="np-bottom-btn" onClick={() => { setNowPlayingOpen(false); setQueueOpen(true); }} aria-label="Queue">
          <ListMusic size={20} />
        </button>
      </div>

      {showLyrics && (
        <div className="np-sheet" onClick={() => setShowLyrics(false)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <div className="np-sheet-head">
              <h3>Lyrics</h3>
              <button className="icon-btn" onClick={() => setShowLyrics(false)} aria-label="Close lyrics"><X size={18} /></button>
            </div>

            {synced && (
              <div className="np-offset">
                <button
                  className="np-offset-btn"
                  onClick={() => currentTrack && setLyricsOffset(currentTrack.id, offset - 0.5)}
                  disabled={offset <= -5}
                  aria-label="Lyrics earlier"
                >
                  <Minus size={14} />
                </button>
                <span className="np-offset-value">{formatOffset(offset)}</span>
                <button
                  className="np-offset-btn"
                  onClick={() => currentTrack && setLyricsOffset(currentTrack.id, offset + 0.5)}
                  disabled={offset >= 5}
                  aria-label="Lyrics later"
                >
                  <Plus size={14} />
                </button>
                <span className="np-offset-label">Lyrics offset</span>
              </div>
            )}

            <div className="np-sheet-body" ref={scroller}>
              {lyricsState === "loading" && <div className="lyrics-note">Finding lyrics…</div>}
              {lyricsState === "none" && <div className="lyrics-note">{NO_LYRICS}</div>}
              {lines?.length && !synced ? <div className="lyrics-note plain">Plain lyrics · this song has no timing</div> : null}
              {lines?.map((line, i) => (
                <p
                  key={`${line.time}-${i}`}
                  data-line={i}
                  className={`lyric-line ${synced ? (i === active ? "active" : "") : "plain"} ${synced && i < active ? "past" : ""}`}
                  onClick={() => synced && seek(line.time - offset)}
                >
                  {line.text}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {showSleep && (
        <div className="np-sheet" onClick={() => setShowSleep(false)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <h3 className="np-sheet-title">Sleep timer</h3>
            <p className="np-sheet-note">Volume fades out over the last 10 seconds.</p>
            <div className="np-more-list">
              {[15, 30, 45, 60].map((minutes) => (
                <button
                  key={minutes}
                  className="np-more-row"
                  onClick={() => { setSleepTimer(minutes); setShowSleep(false); }}
                >
                  <span className="np-more-icon"><Timer size={18} /></span>
                  <span className="np-more-text"><span>In {minutes} minutes</span></span>
                </button>
              ))}
              <button
                className="np-more-row"
                onClick={() => { setSleepTimer(0, "track"); setShowSleep(false); }}
              >
                <span className="np-more-icon"><Timer size={18} /></span>
                <span className="np-more-text"><span>End of current song</span></span>
              </button>
              {sleepActive && (
                <>
                  <div className="popover-sep" />
                  <button className="np-more-row" onClick={() => { setSleepTimer(null); setShowSleep(false); }}>
                    <span className="np-more-icon"><X size={18} /></span>
                    <span className="np-more-text"><span>Turn off sleep timer</span></span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showMore && (
        <div className="np-sheet" onClick={() => setShowMore(false)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <div className="np-more-actions">
              <button className="np-more-action" onClick={() => { toggleLike(currentTrack); setShowMore(false); }}>
                <Heart size={20} fill={liked ? "currentColor" : "none"} /> {liked ? "Remove from Liked" : "Like"}
              </button>
              <button className="np-more-action" onClick={() => void share()}>
                <Share2 size={20} /> Share
              </button>
            </div>
            <div className="np-more-list">
              <button className="np-more-row" onClick={() => { playNext(currentTrack); setShowMore(false); }}>
                <span className="np-more-icon"><SkipForward size={18} /></span>
                <span className="np-more-text"><span>Play next</span></span>
              </button>
              <button className="np-more-row" onClick={() => { addToQueue(currentTrack); setShowMore(false); }}>
                <span className="np-more-icon"><ListMusic size={18} /></span>
                <span className="np-more-text"><span>Add to queue</span></span>
              </button>
              <button className="np-more-row" onClick={() => { void startRadio(currentTrack); setShowMore(false); }}>
                <span className="np-more-icon"><Radio size={18} /></span>
                <span className="np-more-text"><span>Start radio</span></span>
              </button>
              {radioSeed && (
                <button
                  className="np-more-row"
                  onClick={() => {
                    createPlaylist(`Radio · ${radioSeed.title}`, [...queue]);
                    toast("Saved radio as playlist");
                    setShowMore(false);
                  }}
                >
                  <span className="np-more-icon"><Plus size={18} /></span>
                  <span className="np-more-text"><span>Save radio as playlist</span></span>
                </button>
              )}
              <button
                className="np-more-row"
                onClick={() => { void (offline ? removeDownload(currentTrack.id) : downloadTrack(currentTrack)); setShowMore(false); }}
              >
                <span className="np-more-icon">{offline ? <Trash2 size={18} /> : <Download size={18} />}</span>
                <span className="np-more-text"><span>{offline ? "Remove download" : "Save offline"}</span></span>
              </button>
              <button className="np-more-row" onClick={() => { setShowMore(false); navigate({ type: "artist", title: primaryArtist(currentTrack.artist), query: primaryArtist(currentTrack.artist), id: currentTrack.artistId }); }}>
                <span className="np-more-icon"><UserRound size={18} /></span>
                <span className="np-more-text"><span>Open artist</span><small>{primaryArtist(currentTrack.artist)}</small></span>
              </button>
              {currentTrack.albumId && (
                <button className="np-more-row" onClick={() => { setShowMore(false); navigate({ type: "album", id: currentTrack.albumId, title: currentTrack.album }); }}>
                  <span className="np-more-icon"><Disc3 size={18} /></span>
                  <span className="np-more-text"><span>Open album</span><small>{currentTrack.album}</small></span>
                </button>
              )}
              <button className="np-more-row" onClick={() => { setShowMore(false); setShowInfo(true); }}>
                <span className="np-more-icon"><Info size={18} /></span>
                <span className="np-more-text"><span>Song info</span></span>
              </button>
              <button className="np-more-row" onClick={() => { setShowMore(false); setShowSleep(true); }}>
                <span className="np-more-icon"><Timer size={18} /></span>
                <span className="np-more-text"><span>Sleep timer</span></span>
              </button>
              <button className="np-more-row" onClick={() => { setShowMore(false); setShowLyrics(true); }}>
                <span className="np-more-icon"><SlidersHorizontal size={18} /></span>
                <span className="np-more-text"><span>Lyrics and offset</span><small>{formatOffset(offset)}</small></span>
              </button>
              <button className="np-more-row" onClick={() => { setShowMore(false); toast("Radio starts from the artist page"); navigate({ type: "artist", title: primaryArtist(currentTrack.artist), query: primaryArtist(currentTrack.artist), id: currentTrack.artistId }); }}>
                <span className="np-more-icon"><Radio size={18} /></span>
                <span className="np-more-text"><span>More from this artist</span></span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showInfo && (
        <div className="np-sheet" onClick={() => setShowInfo(false)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <h3 className="np-sheet-title">Song info</h3>
            <dl className="np-info-list">
              <div><dt>Title</dt><dd>{currentTrack.title}</dd></div>
              <div><dt>Artist</dt><dd>{currentTrack.artist}</dd></div>
              <div><dt>Album</dt><dd>{currentTrack.album || "—"}</dd></div>
              <div><dt>Genre</dt><dd>{currentTrack.genre || "—"}</dd></div>
              <div><dt>Year</dt><dd>{currentTrack.year || "—"}</dd></div>
              <div><dt>Length</dt><dd>{currentTrack.duration ? formatTime(currentTrack.duration) : "—"}</dd></div>
              <div><dt>Source</dt><dd>{currentTrack.local ? "Local file" : offline ? "Saved offline" : "Catalog stream"}</dd></div>
            </dl>
          </div>
        </div>
      )}

      {showOutput && (
        <OutputSheet
          onClose={() => setShowOutput(false)}
          onOpenPipeline={() => { setShowOutput(false); setPipelineOpen(true); }}
        />
      )}

      {pipelineOpen && <AudioPipeline onClose={() => setPipelineOpen(false)} />}
    </div>
  );
}
