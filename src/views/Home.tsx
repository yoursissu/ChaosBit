import { useEffect, useState } from "react";
import { Play, Sparkles, Compass } from "lucide-react";
import { GENRE_ROWS, loadGenreRow, type GenreRow } from "../lib/api";
import type { Track } from "../types";
import { useApp } from "../state/store";
import { Section, Shelf, TrackCard } from "../components/Cards";

interface LoadedRow {
  row: GenreRow;
  tracks: Track[];
}

function useGenreRows(count: number) {
  const [rows, setRows] = useState<LoadedRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRows([]);
    setLoading(true);
    (async () => {
      // Load shelves one at a time so the catalog API never sees a burst.
      for (const row of GENRE_ROWS.slice(0, count)) {
        if (cancelled) return;
        try {
          const tracks = await loadGenreRow(row, 16);
          if (cancelled) return;
          if (tracks.length) {
            setRows((prev) => [...prev, { row, tracks }]);
            setLoading(false);
          }
        } catch {
          /* skip a shelf that failed to load */
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [count]);

  return { rows, loading };
}

function SkeletonShelf() {
  return (
    <div className="shelf">
      {Array.from({ length: 6 }).map((_, i) => (
        <div className="card skeleton-card" key={i}>
          <div className="skeleton skeleton-art" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
      ))}
    </div>
  );
}

export function Home() {
  const { playTracks, navigate, history, toast } = useApp();
  const { rows, loading } = useGenreRows(6);
  const featured = rows[0];

  return (
    <div className="view">
      <header className="home-head">
        <h1>Listen Now</h1>
      </header>

      <section className="hero">
        <div className="hero-bg">
          {featured?.tracks[0]?.artwork && <img src={featured.tracks[0].artwork} alt="" />}
        </div>
        <div className="hero-grain" />
        <div className="hero-content">
          <span className="hero-chip">Curated mix</span>
          <span className="eyebrow">
            <Sparkles size={13} /> Featured orbit
          </span>
          <h1>{loading ? "Calibrating the sky…" : featured?.row.title ?? "Welcome to ChaosBit"}</h1>
          <p>
            {featured?.tracks[0]
              ? `${featured.tracks[0].title} — ${featured.tracks[0].artist}`
              : "Search the catalog, build a queue, and let the crossfade carry you."}
          </p>
          <div className="hero-actions">
            <button
              className="pill-btn accent"
              disabled={!featured}
              onClick={() => featured && playTracks(featured.tracks, 0, featured.row.title)}
            >
              <Play size={15} fill="currentColor" /> Play mix
            </button>
            <button className="pill-btn" onClick={() => navigate({ type: "explore" })}>
              <Compass size={15} /> Explore
            </button>
            <button
              className="pill-btn ghost"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href).then(
                  () => toast("Link copied"),
                  () => toast("Could not copy")
                );
              }}
            >
              Share
            </button>
          </div>
        </div>
      </section>

      {history.length > 0 && (
        <Section title="Jump back in" subtitle="Recently played">
          <Shelf>
            {history.slice(0, 12).map((track, i) => (
              <TrackCard key={track.id} track={track} tracks={history} index={i} />
            ))}
          </Shelf>
        </Section>
      )}

      {loading ? (
        <Section title="Fresh from the catalog" subtitle="Tuning the receivers">
          <SkeletonShelf />
        </Section>
      ) : (
        rows.map(({ row, tracks }) => (
          <Section
            key={row.id}
            title={row.title}
            subtitle={row.subtitle}
            action={
              <button className="pill-btn ghost" onClick={() => playTracks(tracks, 0, row.title)}>
                <Play size={13} fill="currentColor" /> Play all
              </button>
            }
          >
            <Shelf>
              {tracks.map((track, i) => (
                <TrackCard key={`${row.id}-${track.id}`} track={track} tracks={tracks} index={i} />
              ))}
            </Shelf>
          </Section>
        ))
      )}
    </div>
  );
}

export function Explore() {
  const { navigate, playTracks } = useApp();
  const { rows, loading } = useGenreRows(GENRE_ROWS.length);

  return (
    <div className="view">
      <header className="view-head">
        <h1>Explore</h1>
        <p>Eight constellations of sound, pulled live from the catalog.</p>
      </header>

      {loading && <SkeletonShelf />}

      <div className="genre-grid">
        {rows.map(({ row, tracks }) => (
          <button
            key={row.id}
            className="genre-card"
            onClick={() => navigate({ type: "search", query: row.terms[0], title: row.title })}
          >
            <div className="genre-art">
              {tracks[0]?.artwork && <img src={tracks[0].artwork} alt="" />}
              <span className="genre-play" onClick={(e) => { e.stopPropagation(); playTracks(tracks, 0, row.title); }}>
                <Play size={16} fill="currentColor" />
              </span>
            </div>
            <strong>{row.title}</strong>
            <span>{row.subtitle}</span>
          </button>
        ))}
      </div>

      {rows.map(({ row, tracks }) => (
        <Section key={`row-${row.id}`} title={row.title} subtitle={row.subtitle}>
          <Shelf>
            {tracks.slice(0, 10).map((track, i) => (
              <TrackCard key={`${row.id}-${track.id}`} track={track} tracks={tracks} index={i} />
            ))}
          </Shelf>
        </Section>
      ))}
    </div>
  );
}
