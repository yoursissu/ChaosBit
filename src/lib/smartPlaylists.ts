import type { PlaylistRule, Track } from "../types";

export type { PlaylistRule };

export interface SmartPlaylistContext {
  liked: Track[];
  history: Track[];
  playLog: { id: string; title: string; artist: string; duration: number; at: number }[];
  playCounts: Record<string, number>;
  knownTracks: Map<string, Track>;
}

function dedupeById(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}

function monthStart(now = Date.now()): number {
  const d = new Date(now);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function buildSmartPlaylistTracks(rule: PlaylistRule, ctx: SmartPlaylistContext): Track[] {
  switch (rule.type) {
    case "likedThisMonth": {
      const start = monthStart();
      return ctx.liked.filter((t) => typeof t.likedAt === "number" && (t.likedAt as number) >= start);
    }
    case "mostPlayed": {
      const counts = new Map<string, number>();
      if (rule.period === "30d") {
        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        for (const e of ctx.playLog) {
          if (e.at < cutoff) continue;
          counts.set(e.id, (counts.get(e.id) ?? 0) + 1);
        }
      } else {
        for (const [id, c] of Object.entries(ctx.playCounts)) counts.set(id, c);
        if (!counts.size) {
          for (const e of ctx.playLog) counts.set(e.id, (counts.get(e.id) ?? 0) + 1);
        }
      }
      return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 25)
        .map(([id]) => ctx.knownTracks.get(id) ?? null)
        .filter((t): t is Track => Boolean(t));
    }
    case "recentlyPlayed": {
      return dedupeById(ctx.history).slice(0, 25);
    }
    case "byArtist": {
      const artist = rule.artist.toLowerCase();
      const source = [...ctx.liked, ...ctx.history].filter((t) => t.artist.toLowerCase() === artist);
      return dedupeById(source);
    }
    case "byGenre": {
      const genre = rule.genre.toLowerCase();
      const source = [...ctx.liked, ...ctx.history].filter((t) => {
        const g = (t.genre || "").toLowerCase();
        return g === genre;
      });
      return dedupeById(source);
    }
    case "forgottenFavorites": {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const recentIds = new Set(ctx.playLog.filter((e) => e.at >= cutoff).map((e) => e.id));
      return ctx.liked.filter((t) => !recentIds.has(t.id));
    }
    default:
      return [];
  }
}

export function smartPlaylistLabel(rule: PlaylistRule): string {
  switch (rule.type) {
    case "likedThisMonth":
      return "Liked this month";
    case "mostPlayed":
      return rule.period === "30d" ? "Most played · 30 days" : "Most played · all time";
    case "recentlyPlayed":
      return "Recently played";
    case "byArtist":
      return `By artist · ${rule.artist}`;
    case "byGenre":
      return `By genre · ${rule.genre}`;
    case "forgottenFavorites":
      return "Forgotten favourites";
  }
}