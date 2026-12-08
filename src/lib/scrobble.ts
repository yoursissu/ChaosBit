export interface ScrobbleConfig {
  lastfmApiKey: string;
  lastfmApiSecret: string;
  lastfmSessionKey: string;
  listenbrainzToken: string;
}

export interface ScrobbleTrack {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
}

const cfg: ScrobbleConfig = {
  lastfmApiKey: "",
  lastfmApiSecret: "",
  lastfmSessionKey: "",
  listenbrainzToken: "",
};

export function setScrobbleConfig(next: Partial<ScrobbleConfig>) {
  Object.assign(cfg, next);
}

export function scrobbleConfigured(): { lastfm: boolean; listenbrainz: boolean } {
  return {
    lastfm: !!(cfg.lastfmApiKey && cfg.lastfmSessionKey),
    listenbrainz: !!cfg.listenbrainzToken,
  };
}

async function md5(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("MD5", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Last.fm API signature (md5 of sorted params + secret). */
async function lastfmSig(params: Record<string, string>): Promise<string> {
  const keys = Object.keys(params).sort();
  const base = keys.map((k) => `${k}${params[k]}`).join("") + cfg.lastfmApiSecret;
  return md5(base);
}

export async function lastfmNowPlaying(track: ScrobbleTrack): Promise<void> {
  if (!cfg.lastfmApiKey || !cfg.lastfmSessionKey) return;
  const params: Record<string, string> = {
    method: "track.updateNowPlaying",
    api_key: cfg.lastfmApiKey,
    sk: cfg.lastfmSessionKey,
    track: track.title,
    artist: track.artist,
  };
  if (track.album) params.album = track.album;
  if (track.duration) params.duration = String(Math.round(track.duration));
  params.api_sig = await lastfmSig(params);
  params.format = "json";
  const body = new URLSearchParams(params);
  try {
    await fetch("https://ws.audioscrobbler.com/2.0/", { method: "POST", body });
  } catch {
    /* ignore */
  }
}

export async function lastfmScrobble(track: ScrobbleTrack, timestamp: number): Promise<void> {
  if (!cfg.lastfmApiKey || !cfg.lastfmSessionKey) return;
  const params: Record<string, string> = {
    method: "track.scrobble",
    api_key: cfg.lastfmApiKey,
    sk: cfg.lastfmSessionKey,
    "track[0]": track.title,
    "artist[0]": track.artist,
    "timestamp[0]": String(Math.floor(timestamp / 1000)),
  };
  if (track.album) params["album[0]"] = track.album;
  if (track.duration) params["duration[0]"] = String(Math.round(track.duration));
  params.api_sig = await lastfmSig(params);
  params.format = "json";
  const body = new URLSearchParams(params);
  try {
    await fetch("https://ws.audioscrobbler.com/2.0/", { method: "POST", body });
  } catch {
    /* ignore */
  }
}

export async function listenbrainzNowPlaying(track: ScrobbleTrack): Promise<void> {
  if (!cfg.listenbrainzToken) return;
  const payload = {
    listen_type: "playing_now",
    payload: [
      {
        track_metadata: {
          track_name: track.title,
          artist_name: track.artist,
          release_name: track.album,
          additional_info: track.duration ? { duration: track.duration } : undefined,
        },
      },
    ],
  };
  try {
    await fetch("https://api.listenbrainz.org/1/submit-listens", {
      method: "POST",
      headers: { Authorization: `Token ${cfg.listenbrainzToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    /* ignore */
  }
}

export async function listenbrainzScrobble(track: ScrobbleTrack, timestamp: number): Promise<void> {
  if (!cfg.listenbrainzToken) return;
  const payload = {
    listen_type: "single",
    payload: [
      {
        listened_at: Math.floor(timestamp / 1000),
        track_metadata: {
          track_name: track.title,
          artist_name: track.artist,
          release_name: track.album,
          additional_info: track.duration ? { duration: track.duration } : undefined,
        },
      },
    ],
  };
  try {
    await fetch("https://api.listenbrainz.org/1/submit-listens", {
      method: "POST",
      headers: { Authorization: `Token ${cfg.listenbrainzToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    /* ignore */
  }
}

export async function nowPlaying(track: ScrobbleTrack): Promise<void> {
  await Promise.allSettled([lastfmNowPlaying(track), listenbrainzNowPlaying(track)]);
}

export async function scrobble(track: ScrobbleTrack, timestamp: number): Promise<void> {
  await Promise.allSettled([lastfmScrobble(track, timestamp), listenbrainzScrobble(track, timestamp)]);
}