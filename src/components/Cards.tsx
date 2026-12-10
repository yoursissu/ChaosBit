import { useRef, type ReactNode } from "react";
import { Play, ChevronLeft, ChevronRight } from "lucide-react";
import type { Track } from "../types";
import { useApp } from "../state/store";

export function Section({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <header className="section-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="section-sub">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Shelf({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => {
    ref.current?.scrollBy({ left: dir * Math.max(320, (ref.current?.clientWidth ?? 0) * 0.8), behavior: "smooth" });
  };
  return (
    <div className="shelf-wrap">
      <button className="shelf-nav left" onClick={() => scroll(-1)} aria-label="Scroll left">
        <ChevronLeft size={18} />
      </button>
      <div className={`shelf ${className}`} ref={ref}>
        {children}
      </div>
      <button className="shelf-nav right" onClick={() => scroll(1)} aria-label="Scroll right">
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export function TrackCard({ track, tracks, index }: { track: Track; tracks: Track[]; index: number }) {
  const { playTracks, currentTrack, toggle, navigate } = useApp();
  const active = currentTrack?.id === track.id;
  return (
    <div className={`card ${active ? "active" : ""}`}>
      <button className="card-art" onClick={() => playTracks(tracks, index, `${track.artist} mix`)} aria-label={`Play ${track.title}`}>
        {track.artwork ? <img src={track.artwork} alt="" loading="lazy" /> : <div className="art-fallback" />}
        {track.origin && (
          <span className="card-origin">
          </span>
        )}
        <span className="card-play">
          <Play size={20} fill="currentColor" />
        </span>
      </button>
      <div className="card-meta">
        <button className="card-title" onClick={() => (active ? toggle() : playTracks(tracks, index, `${track.artist} mix`))}>
          {track.title}
        </button>
        <button className="card-sub" onClick={() => navigate({ type: "artist", title: track.artist, query: track.artist })}>
          {track.artist}
        </button>
      </div>
    </div>
  );
}

export function ArtworkCard({
  title,
  subtitle,
  artwork,
  onOpen,
  onPlay,
  round = false,
}: {
  title: string;
  subtitle?: string;
  artwork?: string;
  onOpen: () => void;
  onPlay?: () => void;
  round?: boolean;
}) {
  return (
    <div className="card">
      <button className={`card-art ${round ? "round" : ""}`} onClick={onOpen} aria-label={`Open ${title}`}>
        {artwork ? <img src={artwork} alt="" loading="lazy" /> : <div className="art-fallback">{round ? <span className="art-letter">{title.slice(0, 1)}</span> : null}</div>}
        {onPlay && (
          <span
            className="card-play"
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.stopPropagation();
                onPlay();
              }
            }}
          >
            <Play size={20} fill="currentColor" />
          </span>
        )}
      </button>
      <div className="card-meta">
        <button className="card-title" onClick={onOpen}>
          {title}
        </button>
        {subtitle && <span className="card-sub static">{subtitle}</span>}
      </div>
    </div>
  );
}

