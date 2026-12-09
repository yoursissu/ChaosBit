import { Activity, CalendarDays, Clock, Disc3, Mic2, Trash2 } from "lucide-react";
import { useApp } from "../state/store";
import { formatLongTime } from "../lib/utils";
import { TrackList } from "../components/TrackList";
import { Section } from "../components/Cards";
import type { Track } from "../types";

const DAY = 24 * 60 * 60 * 1000;

interface Tally {
  plays: number;
  artists: Map<string, number>;
  songs: Map<string, { title: string; artist: string; plays: number }>;
  seconds: number;
}

function tally(events: { id: string; title: string; artist: string; duration: number }[]): Tally {
  const out: Tally = { plays: 0, artists: new Map(), songs: new Map(), seconds: 0 };
  for (const event of events) {
    out.plays += 1;
    out.seconds += event.duration || 0;
    out.artists.set(event.artist, (out.artists.get(event.artist) ?? 0) + 1);
    const song = out.songs.get(event.id);
    if (song) song.plays += 1;
    else out.songs.set(event.id, { title: event.title, artist: event.artist, plays: 1 });
  }
  return out;
}

function topEntries(map: Map<string, number>, limit: number): [string, number][] {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

function ArtistBars({ entries }: { entries: [string, number][] }) {
  if (!entries.length) return <div className="empty-state">No plays in this period yet.</div>;
  const max = entries[0][1] || 1;
  return (
    <div className="artist-bars">
      {entries.map(([artist, plays], i) => (
        <div className="artist-bar" key={artist}>
          <span className="ab-rank">{i + 1}</span>
          <span className="ab-name">{artist}</span>
          <span className="ab-track">
            <span className="ab-fill" style={{ width: `${Math.max(6, (plays / max) * 100)}%` }} />
          </span>
          <span className="ab-count">{plays}</span>
        </div>
      ))}
    </div>
  );
}

export function StatsView() {
  const { history, playLog, liked, playlists, listenedSeconds, clearHistory } = useApp();

  const now = Date.now();
  const recent = playLog.filter((e) => now - e.at <= 30 * DAY);
  const allTime = tally(playLog);
  const last30 = tally(recent);

  // Track objects for the top lists, so rows stay playable.
  const known = new Map<string, Track>();
  for (const t of [...liked, ...history, ...playlists.flatMap((p) => p.tracks)]) known.set(t.id, t);

  const byTitle = new Map<string, Track>();
  for (const t of known.values()) byTitle.set(`${t.title}::${t.artist}`, t);

  // Only songs this device still has a playable copy of are listed.
  const playableTop = (source: Tally, limit: number): Track[] =>
    [...source.songs.values()]
      .sort((a, b) => b.plays - a.plays)
      .map((row) => byTitle.get(`${row.title}::${row.artist}`))
      .filter((t): t is Track => Boolean(t && t.src))
      .slice(0, limit);

  const topArtistsAll = topEntries(allTime.artists, 8);
  const topArtists30 = topEntries(last30.artists, 5);
  const topSongsAll = playableTop(allTime, 10);
  const topSongs30 = playableTop(last30, 5);

  return (
    <div className="view view-stats">
      <header className="view-head">
        <h1>Listening stats</h1>
        <p>Counted from this device's play log — nothing is uploaded anywhere.</p>
      </header>

      <div className="stat-grid">
        <div className="stat-card">
          <Clock size={18} />
          <strong>{formatLongTime(listenedSeconds)}</strong>
          <span>Time listened (all time)</span>
        </div>
        <div className="stat-card">
          <CalendarDays size={18} />
          <strong>{formatLongTime(Math.round(last30.seconds))}</strong>
          <span>Song time started (30 days)</span>
        </div>
        <div className="stat-card">
          <Activity size={18} />
          <strong>{allTime.plays}</strong>
          <span>Tracks started (all time)</span>
        </div>
        <div className="stat-card">
          <Mic2 size={18} />
          <strong>{allTime.artists.size}</strong>
          <span>Artists played (all time)</span>
        </div>
        <div className="stat-card">
          <Disc3 size={18} />
          <strong>{allTime.songs.size}</strong>
          <span>Different songs (all time)</span>
        </div>
        <div className="stat-card">
          <Activity size={18} />
          <strong>{last30.plays}</strong>
          <span>Tracks started (30 days)</span>
        </div>
      </div>

      <Section title="Top artists" subtitle="Last 30 days">
        <ArtistBars entries={topArtists30} />
      </Section>

      <Section title="Top artists" subtitle="All time">
        <ArtistBars entries={topArtistsAll} />
      </Section>

      {topSongs30.length > 0 && (
        <Section title="Top songs" subtitle="Last 30 days">
          <TrackList tracks={topSongs30} label="Top songs · 30 days" compact showAlbum={false} />
        </Section>
      )}

      {topSongsAll.length > 0 && (
        <Section title="Top songs" subtitle="All time">
          <TrackList tracks={topSongsAll} label="Top songs · all time" compact showAlbum={false} />
        </Section>
      )}

      {history.length > 0 && (
        <Section title="Recently played" subtitle="Newest first">
          <TrackList tracks={history} label="Recently played" compact showAlbum={false} />
        </Section>
      )}

      <button className="pill-btn danger" onClick={clearHistory}>
        <Trash2 size={14} /> Clear listening history
      </button>
    </div>
  );
}

export type { Tally };
