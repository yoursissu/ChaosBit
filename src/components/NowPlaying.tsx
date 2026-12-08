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
  MessageCircle,
  ListMusic,
  Cast,
  MoreHorizontal,
  X,
  Share2,
  ThumbsDown,
  Plus,
  Radio,
  Download,
  Disc3,
  UserRound,
  Info,
  Timer,
  SlidersHorizontal,
  FileText,
} from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { fetchLyrics, activeLyricIndex } from "../lib/lyrics";
import { formatTime } from "../lib/utils";
import type { LyricLine } from "../types";
import { AudioPipeline } from "./AudioPipeline";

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
    account,
    setQueueOpen,
    navigate,
  } = useApp();
  const snap = usePlayback();
  const [lines, setLines] = useState<LyricLine[] | null>(null);
  const [lyricsState, setLyricsState] = useState<"idle" | "loading" | "none">("idle");
  const [showLyrics, setShowLyrics] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showOutput, setShowOutput] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!currentTrack) return;
    let cancelled = false;
    setLines(null);
    setLyricsState("loading");
    fetchLyrics(currentTrack)
      .then((result) => {
        if (cancelled) return;
        setLines(result);
        setLyricsState(result ? "idle" : "none");
      })
      .catch(() => {
        if (!cancelled) setLyricsState("none");
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const active = useMemo(() => (lines ? activeLyricIndex(lines, snap.time) : -1), [lines, snap.time]);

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
  const pct = duration ? (snap.time / duration) * 100 : 0;
  const liked = isLiked(currentTrack);
  const previewLine =
    active >= 0 && lines ? lines[active].text : lines && lines.length ? lines[0].text : "Lyrics unavailable";

  const close = () => setNowPlayingOpen(false);

  const moreItems = [
    { icon: <Radio size={18} />, label: "Revert to original" },
    { icon: <Play size={18} />, label: "Convert to video" },
    { icon: <Plus size={18} />, label: "Add to playlist" },
    { icon: <Radio size={18} />, label: "Start radio" },
    { icon: <SkipForward size={18} />, label: "Play next" },
    { icon: <ListMusic size={18} />, label: "Add to queue" },
    { icon: <Download size={18} />, label: "Download" },
    { icon: <Disc3 size={18} />, label: "Open album", sub: currentTrack.album },
    { icon: <UserRound size={18} />, label: "Open artist", sub: currentTrack.artist },
    { icon: <Info size={18} />, label: "Song Info" },
    { icon: <Timer size={18} />, label: "Sleep timer" },
    { icon: <SlidersHorizontal size={18} />, label: "Lyrics offset" },
    { icon: <FileText size={18} />, label: "Copy log" },
  ];

  return (
    <div
      className="np-overlay"
      onTouchStart={(e) => { touchStartY.current = e.touches[0]?.clientY ?? null; }}
      onTouchEnd={(e) => {
        const start = touchStartY.current;
        const end = e.changedTouches[0]?.clientY ?? null;
        if (start !== null && end !== null && end - start > 100) {
          if (showLyrics || showMore || showOutput) {
            setShowLyrics(false); setShowMore(false); setShowOutput(false);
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

      <div className="np-art-wrap">
        <div className="np-art">
          {currentTrack.artwork ? <img src={currentTrack.artwork} alt={`${currentTrack.album} artwork`} /> : <div className="art-fallback" />}
          <button className="np-bestpart" type="button">
            <Music size={14} /> Best Part
          </button>
        </div>
      </div>

      <div className="np-meta-row">
        <div className="np-meta-text">
          <h1>{currentTrack.title}</h1>
          <button className="np-artist-link" onClick={() => navigate({ type: "artist", title: currentTrack.artist, query: currentTrack.artist, id: currentTrack.artistId })}>{currentTrack.artist}</button>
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
        <input
          className="range progress"
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(snap.time, duration || 1)}
          onChange={(e) => seek(parseFloat(e.target.value))}
          aria-label="Seek"
          style={{ background: `linear-gradient(to right, #FF4D6D ${pct}%, rgba(255,255,255,0.18) ${pct}%)` }}
        />
        <div className="np-times">
          <span>{formatTime(snap.time)}</span>
          <span>-{formatTime(Math.max(0, duration - snap.time))}</span>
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
          style={{ background: `linear-gradient(to right, #FF4D6D ${(settings.muted ? 0 : settings.volume) * 100}%, rgba(255,255,255,0.18) ${(settings.muted ? 0 : settings.volume) * 100}%)` }}
        />
        <Volume2 size={16} />
      </div>

      <div className="np-bottombar">
        <button className="np-bottom-btn" aria-label="Comments">
          <MessageCircle size={20} />
        </button>
        <button className="np-device-pill" onClick={() => setShowOutput(true)}>
          <Cast size={16} />
          <span>{account?.name ? `${account.name}'s Phone` : "This device"}</span>
        </button>
        <button className="np-bottom-btn" onClick={() => setQueueOpen(true)} aria-label="Queue">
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
            <div className="np-sheet-body" ref={scroller}>
              {lyricsState === "loading" && <div className="lyrics-note">Aligning lyrics…</div>}
              {lyricsState === "none" && <div className="lyrics-note">No lyrics found for this track.</div>}
              {lines?.map((line, i) => (
                <p
                  key={`${line.time}-${i}`}
                  data-line={i}
                  className={`lyric-line ${i === active ? "active" : ""} ${i < active ? "past" : ""}`}
                  onClick={() => seek(line.time)}
                >
                  {line.text}
                </p>
              ))}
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
                <Heart size={20} fill={liked ? "currentColor" : "none"} /> Like
              </button>
              <button className="np-more-action" onClick={() => { toast("Disliked"); setShowMore(false); }}>
                <ThumbsDown size={20} /> Dislike
              </button>
              <button className="np-more-action" onClick={async () => { try { await navigator.clipboard.writeText(`${currentTrack.title} — ${currentTrack.artist}`); toast("Copied"); } catch { toast("Clipboard unavailable"); } setShowMore(false); }}>
                <Share2 size={20} /> Share
              </button>
            </div>
            <div className="np-more-list">
              {moreItems.map((item) => (
                <button
                  key={item.label}
                  className="np-more-row"
                  onClick={() => { toast(item.label); setShowMore(false); }}
                >
                  <span className="np-more-icon">{item.icon}</span>
                  <span className="np-more-text">
                    <span>{item.label}</span>
                    {item.sub && <small>{item.sub}</small>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showOutput && (
        <div className="np-sheet" onClick={() => setShowOutput(false)}>
          <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="np-sheet-handle" />
            <h3 className="np-sheet-title">Audio output</h3>
            <div className="np-output-list">
              <div className="np-output-card selected">
                <div className="icon-tile pink"><Volume2 size={18} /></div>
                <div className="np-output-text">
                  <strong>{account?.name ? `${account.name}'s Phone` : "This device"}</strong>
                  <span>Playing here</span>
                </div>
                <span className="np-check">✓</span>
              </div>
              <button className="np-output-card" onClick={() => toast("Cast not available in browser")}>
                <div className="icon-tile violet"><Cast size={18} /></div>
                <div className="np-output-text">
                  <strong>Cast</strong>
                  <span>Chromecast and Google Cast speakers</span>
                </div>
                <ChevronRight size={16} />
              </button>
              <div className="np-output-card np-volume-card">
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
                  style={{ background: `linear-gradient(to right, #FF4D6D ${(settings.muted ? 0 : settings.volume) * 100}%, rgba(255,255,255,0.18) ${(settings.muted ? 0 : settings.volume) * 100}%)` }}
                />
              </div>
              <button className="np-output-card" onClick={() => setPipelineOpen(true)}>
                <div className="icon-tile violet"><SlidersHorizontal size={18} /></div>
                <div className="np-output-text">
                  <strong>Audio Pipeline</strong>
                  <span>16-bit PCM</span>
                </div>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {pipelineOpen && <AudioPipeline onClose={() => setPipelineOpen(false)} />}
    </div>
  );
}