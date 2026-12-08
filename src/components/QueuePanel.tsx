import { useEffect, useState } from "react";
import { Heart, Play, Pause, SkipBack, SkipForward, Volume2, GripVertical, Infinity as InfinityIcon, MoreHorizontal, Plus } from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { formatTime } from "../lib/utils";

export function QueuePanel() {
  const {
    queueOpen,
    setQueueOpen,
    queue,
    index,
    currentTrack,
    moveInQueue,
    toggle,
    next,
    prev,
    seek,
    settings,
    updateSettings,
    toggleLike,
    isLiked,
  } = useApp();
  const snap = usePlayback();
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!queueOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setQueueOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [queueOpen]);

  if (!queueOpen) return null;

  const upNext = queue.map((t, i) => ({ t, i })).filter(({ i }) => i !== index);
  const duration = snap.duration || currentTrack?.duration || 0;
  const pct = duration ? (snap.time / duration) * 100 : 0;
  const liked = currentTrack ? isLiked(currentTrack) : false;

  return (
    <div className="queue-overlay" onClick={() => setQueueOpen(false)}>
      <aside className="queue-panel" onClick={(e) => e.stopPropagation()}>
        <div className="queue-drag-handle" />

        {currentTrack && (
          <div className="queue-now">
            <span className="q-art large">
              {currentTrack.artwork ? <img src={currentTrack.artwork} alt="" /> : <span className="art-fallback" />}
            </span>
            <div className="q-text">
              <span className="q-title large">{currentTrack.title}</span>
              <span className="q-artist">{currentTrack.artist}</span>
            </div>
            <div className="queue-now-actions">
              <button className={`icon-btn ${liked ? "liked" : ""}`} onClick={() => toggleLike(currentTrack)} aria-label="Like">
                <Heart size={18} fill={liked ? "currentColor" : "none"} />
              </button>
              <button className="icon-btn" aria-label="More">
                <MoreHorizontal size={18} />
              </button>
            </div>
          </div>
        )}

        <div className="queue-head">
          <h3>Queue</h3>
          <button className="queue-select-btn">Select</button>
        </div>

        <div className="queue-autoplay">
          <div className="icon-tile violet"><InfinityIcon size={18} /></div>
          <div className="queue-autoplay-text">
            <strong>AutoPlay</strong>
            <span>Similar music, selected to play next</span>
          </div>
          <button className="icon-btn" aria-label="Add to queue">
            <Plus size={18} />
          </button>
        </div>

        <div className="queue-list">
          {upNext.length === 0 && <p className="side-hint">Nothing queued after this track.</p>}
          {upNext.map(({ t, i }) => (
            <div
              key={`${t.id}-${i}`}
              className={`queue-row ${i === index ? "current" : ""}`}
              draggable
              onDragStart={() => setDragIndex(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== i) {
                  const dir = i > dragIndex ? 1 : -1;
                  const steps = Math.abs(i - dragIndex);
                  for (let s = 0; s < steps; s++) moveInQueue(dragIndex + (dir > 0 ? s : -s), dir as -1 | 1);
                }
                setDragIndex(null);
              }}
            >
              <span className="q-art">
                {t.artwork ? <img src={t.artwork} alt="" /> : <span className="art-fallback" />}
              </span>
              <span className="q-text">
                <span className="q-title">{t.title}</span>
                <span className="q-artist">{t.artist}</span>
              </span>
              <span className="q-handle"><GripVertical size={16} /></span>
            </div>
          ))}
        </div>

        <div className="queue-bottom">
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
            <button className="np-skip grey" onClick={prev} aria-label="Previous"><SkipBack size={22} fill="currentColor" /></button>
            <button className="np-play" onClick={toggle} aria-label={snap.playing ? "Pause" : "Play"}>
              {snap.playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
            </button>
            <button className="np-skip white" onClick={next} aria-label="Next"><SkipForward size={22} fill="currentColor" /></button>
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
        </div>
      </aside>
    </div>
  );
}