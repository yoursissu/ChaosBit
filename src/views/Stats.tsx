import { Activity, Clock, Disc3, Mic2, Trash2 } from "lucide-react";
import { useApp } from "../state/store";
import { formatLongTime } from "../lib/utils";
import { TrackList } from "../components/TrackList";
import { Section } from "../components/Cards";

export function StatsView() {
  const { history, playCounts, artistPlays, listenedSeconds, clearHistory } = useApp();

  const totalPlays = Object.values(playCounts).reduce((a, b) => a + b, 0);
  const topArtists = Object.entries(artistPlays)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const maxArtist = topArtists[0]?.[1] ?? 1;

  const topTracks = history
    .map((t) => ({ track: t, plays: playCounts[t.id] ?? 0 }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 10)
    .map((x) => x.track);

  return (
    <div className="view view-stats">
      <header className="view-head">
        <h1>Listening stats</h1>
        <p>Counted locally in this browser — nothing is uploaded anywhere.</p>
      </header>

      <div className="stat-grid">
        <div className="stat-card">
          <Clock size={18} />
          <strong>{formatLongTime(listenedSeconds)}</strong>
          <span>Time listened</span>
        </div>
        <div className="stat-card">
          <Activity size={18} />
          <strong>{totalPlays}</strong>
          <span>Tracks started</span>
        </div>
        <div className="stat-card">
          <Mic2 size={18} />
          <strong>{Object.keys(artistPlays).length}</strong>
          <span>Artists played</span>
        </div>
        <div className="stat-card">
          <Disc3 size={18} />
          <strong>{history.length}</strong>
          <span>Unique tracks in history</span>
        </div>
      </div>

      <Section title="Top artists" subtitle="By number of plays">
        {topArtists.length === 0 ? (
          <div className="empty-state">Play something and your top artists will chart here.</div>
        ) : (
          <div className="artist-bars">
            {topArtists.map(([artist, plays], i) => (
              <div className="artist-bar" key={artist}>
                <span className="ab-rank">{i + 1}</span>
                <span className="ab-name">{artist}</span>
                <span className="ab-track">
                  <span className="ab-fill" style={{ width: `${Math.max(6, (plays / maxArtist) * 100)}%` }} />
                </span>
                <span className="ab-count">{plays}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      {topTracks.length > 0 && (
        <Section title="Most played" subtitle="Your heavy rotation">
          <TrackList tracks={topTracks} label="Most played" compact />
        </Section>
      )}

      {history.length > 0 && (
        <Section title="Full history">
          <TrackList tracks={history} label="History" compact />
        </Section>
      )}

      <button className="pill-btn danger" onClick={clearHistory}>
        <Trash2 size={14} /> Clear listening history
      </button>
    </div>
  );
}
