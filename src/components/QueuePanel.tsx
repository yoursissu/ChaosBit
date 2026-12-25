import { useEffect, useRef, useState } from "react";
import { Heart, Play, Pause, SkipBack, SkipForward, Volume2, GripVertical, Infinity as InfinityIcon, X, Trash2, Share2 } from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { useI18n } from "../i18n";
import { formatTime } from "../lib/utils";
import { buildQueueShareText, parseQueueShareText, shareText } from "../lib/queueShare";

export function QueuePanel() {
  const { t } = useI18n();
  const {
    queueOpen,
    setQueueOpen,
    queue,
    index,
    currentTrack,
    removeFromQueue,
    clearUpcoming,
    reorderQueue,
    toggle,
    next,
    prev,
    seek,
    settings,
    updateSettings,
    toggleLike,
    isLiked,
    importSharedQueue,
    toast,
  } = useApp();
  const snap = usePlayback();
  const [dragging, setDragging] = useState<number | null>(null);
  const [importText, setImportText] = useState("");
  const [parsedIds, setParsedIds] = useState<string[] | null>(null);
  const [importing, setImporting] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!queueOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setQueueOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [queueOpen, setQueueOpen]);

  if (!queueOpen) return null;

  const upcoming = queue.map((t, i) => ({ t, i })).filter(({ i }) => i > index);
  const duration = snap.duration || currentTrack?.duration || 0;
  const pct = duration ? (snap.time / duration) * 100 : 0;
  const liked = currentTrack ? isLiked(currentTrack) : false;

  // Pointer drag: the handle moves the row under the pointer, live.
  const startDrag = (rowIndex: number) => (event: React.PointerEvent) => {
    event.preventDefault();
    setDragging(rowIndex);
    const move = (e: PointerEvent) => {
      const list = listRef.current;
      if (!list) return;
      const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-queue-index]"));
      const el = rows.find((row) => {
        const box = row.getBoundingClientRect();
        return e.clientY >= box.top && e.clientY <= box.bottom;
      });
      if (!el) return;
      const target = Number(el.dataset.queueIndex);
      if (!Number.isFinite(target) || target === rowIndex) return;
      reorderQueue(rowIndex, target);
      rowIndex = target;
      setDragging(target);
    };
    const up = () => {
      setDragging(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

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
            </div>
          </div>
        )}

        <div className="queue-head">
          <h3>Queue</h3>
          <div className="row-actions" style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            {queue.length > 0 && (
              <button
                className="queue-clear"
                onClick={async () => {
                  const title = currentTrack?.title ? `${currentTrack.title} queue` : "Shared queue";
                  const { text, capped } = buildQueueShareText(title, queue);
                  await shareText(title, text);
                  toast(capped ? "Only the first 100 tracks were shared" : "Queue ready to share");
                }}
              >
                <Share2 size={13} /> Share
              </button>
            )}
            {upcoming.length > 0 && (
              <button className="queue-clear" onClick={clearUpcoming}>
                <Trash2 size={13} /> Clear
              </button>
            )}
          </div>
        </div>

        <div className="queue-autoplay">
          <div className="icon-tile violet"><InfinityIcon size={18} /></div>
          <div className="queue-autoplay-text">
            <strong>AutoPlay</strong>
            <span>{settings.autoPlay ? "Similar music plays when the queue ends" : "Off — playback stops at the last track"}</span>
          </div>
          <button
            className={`switch ${settings.autoPlay ? "on" : ""}`}
            onClick={() => updateSettings({ autoPlay: !settings.autoPlay })}
            role="switch"
            aria-checked={settings.autoPlay}
            aria-label="AutoPlay"
            type="button"
          >
            <span />
          </button>
        </div>

        <div className="queue-list" ref={listRef}>
          {upcoming.length === 0 && <p className="side-hint">{t("queue.empty")}</p>}
          {upcoming.map(({ t, i }) => (
            <div
              key={`${t.id}-${i}`}
              data-queue-index={i}
              className={`queue-row ${dragging === i ? "dragging" : ""}`}
            >
              <span
                className="q-handle"
                onPointerDown={startDrag(i)}
                role="button"
                tabIndex={0}
                aria-label={`Reorder ${t.title}`}
                title="Drag to reorder"
              >
                <GripVertical size={16} />
              </span>
              <span className="q-art">
                {t.artwork ? <img src={t.artwork} alt="" /> : <span className="art-fallback" />}
              </span>
              <span className="q-text">
                <span className="q-title">{t.title}</span>
                <span className="q-artist">{t.artist}</span>
              </span>
              <button className="icon-btn q-remove" onClick={() => removeFromQueue(i)} aria-label={`Remove ${t.title} from queue`}>
                <X size={16} />
              </button>
            </div>
          ))}
        </div>

        <div className="queue-import" style={{ padding: "8px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
          <input
            className="sync-input"
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setParsedIds(parseQueueShareText(e.target.value));
            }}
            placeholder="Paste a shared queue here"
            aria-label="Import queue"
            spellCheck={false}
          />
          {parsedIds && (
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span style={{ fontSize: 12, opacity: 0.8 }}>{parsedIds.length} tracks found</span>
              <button
                className="pill-btn accent"
                disabled={importing}
                onClick={async () => {
                  setImporting(true);
                  const res = await importSharedQueue(parsedIds, "replace");
                  setImporting(false);
                  setImportText("");
                  setParsedIds(null);
                  toast(
                    res.skipped > 0
                      ? `${res.imported} imported, ${res.skipped} could not be found and were skipped`
                      : `${res.imported} imported`
                  );
                }}
              >
                Replace queue
              </button>
              <button
                className="pill-btn"
                disabled={importing}
                onClick={async () => {
                  setImporting(true);
                  const res = await importSharedQueue(parsedIds, "add");
                  setImporting(false);
                  setImportText("");
                  setParsedIds(null);
                  toast(
                    res.skipped > 0
                      ? `${res.imported} added, ${res.skipped} could not be found and were skipped`
                      : `${res.imported} added`
                  );
                }}
              >
                Add to queue
              </button>
            </div>
          )}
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
              <span>{formatTime(duration)}</span>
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
