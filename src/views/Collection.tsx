import { useEffect, useState } from "react";
import { Play, Loader } from "lucide-react";
import { lookupTracks, searchTracks, artwork } from "../lib/api";
import type { Track } from "../types";
import { useApp } from "../state/store";
import { TrackList } from "../components/TrackList";
import { formatLongTime } from "../lib/utils";

function useTracks(loader: () => Promise<Track[]>, deps: unknown[]) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loader()
      .then((result) => {
        if (!cancelled) setTracks(result);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { tracks, loading, error };
}

export function AlbumView({ id, title }: { id: string; title?: string }) {
  const { playTracks } = useApp();
  const { tracks, loading, error } = useTracks(() => lookupTracks(id, 60), [id]);
  const albumName = title ?? tracks[0]?.album ?? "Album";
  const artist = tracks[0]?.artist ?? "";
  const cover = tracks[0]?.artwork || artwork(undefined);

  return (
    <div className="view">
      <header className="page-header">
        <div className="page-art">{cover ? <img src={cover} alt="" /> : <div className="art-fallback" />}</div>
        <div className="page-head-text">
          <span className="eyebrow">Album</span>
          <h1>{albumName}</h1>
          <p className="page-sub">
            {artist}
            {tracks.length ? ` · ${tracks.length} tracks · ${formatLongTime(tracks.reduce((s, t) => s + t.duration, 0))}` : ""}
          </p>
          {tracks.length > 0 && (
            <button className="pill-btn accent" onClick={() => playTracks(tracks, 0, albumName)}>
              <Play size={15} fill="currentColor" /> Play album
            </button>
          )}
        </div>
      </header>

      {loading && (
        <div className="empty-state">
          <Loader size={16} className="spin" /> Loading album…
        </div>
      )}
      {error && <div className="error-box">{error}</div>}
      {!loading && <TrackList tracks={tracks} label={albumName} showIndex emptyMessage="No playable tracks on this album." />}
    </div>
  );
}

export function ArtistView({ query, title }: { query: string; title?: string }) {
  const { playTracks } = useApp();
  const name = title ?? query;
  const { tracks, loading, error } = useTracks(() => searchTracks(query, 40), [query]);
  const cover = tracks[0]?.artwork;

  return (
    <div className="view">
      <header className="page-header">
        <div className="page-art round">{cover ? <img src={cover} alt="" /> : <div className="art-fallback" />}</div>
        <div className="page-head-text">
          <span className="eyebrow">Artist</span>
          <h1>{name}</h1>
          <p className="page-sub">{tracks.length ? `${tracks.length} tracks available` : "Searching the catalog"}</p>
          {tracks.length > 0 && (
            <button className="pill-btn accent" onClick={() => playTracks(tracks, 0, name)}>
              <Play size={15} fill="currentColor" /> Play artist
            </button>
          )}
        </div>
      </header>

      {loading && (
        <div className="empty-state">
          <Loader size={16} className="spin" /> Gathering tracks…
        </div>
      )}
      {error && <div className="error-box">{error}</div>}
      {!loading && (
        <TrackList tracks={tracks} label={name} compact emptyMessage="Nothing playable found for this artist." />
      )}
    </div>
  );
}
