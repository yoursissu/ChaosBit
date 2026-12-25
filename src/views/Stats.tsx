import { Activity, CalendarDays, Clock, Disc3, Flame, Mic2, Trash2, Trophy } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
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

const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function computeStreaks(events: { at: number }[]): { current: number; best: number } {
  const days = new Set(events.map((e) => dayNumber(e.at)));
  const sorted = [...days].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    if (prev !== null && d - prev === DAY_MS) run += 1;
    else run = 1;
    if (run > best) best = run;
    prev = d;
  }
  const today = dayNumber(Date.now());
  let current = 0;
  let check: number | null = days.has(today) ? today : days.has(today - DAY_MS) ? today - DAY_MS : null;
  while (check !== null && days.has(check)) {
    current += 1;
    check -= DAY_MS;
  }
  return { current, best };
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
  const { t } = useI18n();

  const now = Date.now();
  const recent = playLog.filter((e) => now - e.at <= 30 * DAY);
  const allTime = tally(playLog);
  const last30 = tally(recent);
  const streaks = computeStreaks(playLog);

  // Most active hour in the last 30 days.
  const hourCounts = new Array(24).fill(0);
  for (const e of recent) hourCounts[new Date(e.at).getHours()] += 1;
  let topHour = -1;
  let topHourCount = 0;
  let secondHourCount = 0;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > topHourCount) {
      secondHourCount = topHourCount;
      topHourCount = hourCounts[h];
      topHour = h;
    } else if (hourCounts[h] > secondHourCount) {
      secondHourCount = hourCounts[h];
    }
  }
  const showHour = recent.length >= 5 && topHourCount >= 5 && topHourCount - secondHourCount >= 2;

  // Best day in the last 30 days.
  const dayCounts = new Map<number, number>();
  for (const e of recent) {
    const d = dayNumber(e.at);
    dayCounts.set(d, (dayCounts.get(d) ?? 0) + 1);
  }
  let bestDay: number | null = null;
  let bestDayCount = 0;
  for (const [d, c] of dayCounts) {
    if (c > bestDayCount) {
      bestDayCount = c;
      bestDay = d;
    }
  }
  const bestDayTopSong = bestDay === null
    ? null
    : (() => {
        const counts = new Map<string, { title: string; artist: string; plays: number }>();
        for (const e of recent) {
          if (dayNumber(e.at) !== bestDay) continue;
          const key = `${e.title}::${e.artist}`;
          const row = counts.get(key);
          if (row) row.plays += 1;
          else counts.set(key, { title: e.title, artist: e.artist, plays: 1 });
        }
        return [...counts.values()].sort((a, b) => b.plays - a.plays)[0] ?? null;
      })();
  const showPatterns = recent.length >= 5 && (showHour || (bestDay !== null && bestDayCount >= 2));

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
        <div className="stat-card">
          <Flame size={18} />
          <strong>{streaks.current > 0 ? streaks.current : t("stats.streak.noStreak")}</strong>
          <span>{t("stats.streak.current")}{streaks.current > 0 ? ` (${streaks.current === 1 ? t("stats.streak.day") : t("stats.streak.days")})` : ""}</span>
        </div>
        <div className="stat-card">
          <Trophy size={18} />
          <strong>{streaks.best > 0 ? streaks.best : t("stats.streak.noStreak")}</strong>
          <span>{t("stats.streak.best")}{streaks.best > 0 ? ` (${streaks.best === 1 ? t("stats.streak.day") : t("stats.streak.days")})` : ""}</span>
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

      {showPatterns && (
        <Section title={t("stats.patterns.title")} subtitle="Last 30 days">
          <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
            {showHour && (
              <div>
                {t("stats.patterns.mostActiveHour")} {topHour % 12 || 12} {topHour < 12 ? "AM" : "PM"}
              </div>
            )}
            {bestDay !== null && bestDayCount >= 2 && (
              <div>
                {t("stats.patterns.bestDay")} {new Date(bestDay).toLocaleDateString()}
                {bestDayTopSong ? ` — ${t("stats.patterns.topSong")} ${bestDayTopSong.title}` : ""}
              </div>
            )}
          </div>
        </Section>
      )}

      <button className="pill-btn danger" onClick={() => { if (window.confirm(t("stats.clearConfirm"))) clearHistory(); }}>
        <Trash2 size={14} /> Clear listening history
      </button>
    </div>
  );
}

export type { Tally };
