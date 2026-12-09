import { useEffect, useState } from "react";
import { Heart, Home, Music2, Play, Repeat, Repeat1 } from "lucide-react";
import { useApp, usePlayback } from "../state/store";

/** Scroll distance that still counts as an accidental nudge. */
const MIN_SCROLL = 10;
/** How long the bar stays after the last scroll. */
const HIDE_DELAY = 1500;

function scrollTopOf(target: EventTarget | null): number {
  if (target === document || target === window) return window.scrollY;
  if (target instanceof Element) return target.scrollTop;
  return 0;
}

/**
 * Phone mini player. Hidden while the user is idle; a scroll brings it up for
 * a moment so the current track, like and repeat stay within reach.
 */
export function ScrollMiniPlayer() {
  const {
    currentTrack,
    toggleLike,
    isLiked,
    settings,
    updateSettings,
    setNowPlayingOpen,
    navigate,
    toggle,
  } = useApp();
  const snap = usePlayback();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let lastTop = 0;
    let accumulated = 0;
    let hideTimer = 0;

    const onScroll = (event: Event) => {
      const top = scrollTopOf(event.target);
      accumulated += Math.abs(top - lastTop);
      lastTop = top;
      if (accumulated < MIN_SCROLL) return;
      accumulated = 0;
      setVisible(true);
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setVisible(false), HIDE_DELAY);
    };

    // One listener for every scroller in the app (scroll does not bubble).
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
    <aside
      className={`scroll-mini ${visible ? "is-visible" : ""}`}
      aria-hidden={!visible}
      aria-label="Mini player"
    >
      <button className="sm-home" onClick={() => navigate({ type: "home" })} aria-label="Home">
        <Home size={18} />
      </button>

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
    </aside>
  );
}
