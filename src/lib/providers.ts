/**
 * Modular audio source providers.
 *
 * Contract:
 *  - A LosslessSourceProvider resolves a track to a playable audio URL (FLAC/ALAC)
 *    served over HTTPS with CORS headers (or via a CORS proxy). The browser's
 *    HTMLAudioElement + Web Audio graph then decodes it (system FLAC decoder).
 *  - If resolution fails or the stream errors, the player falls back to
 *    YouTubeMusicFallbackProvider, which resolves a YouTube Music video and plays
 *    it through YouTube's official embedded player (no audio extraction).
 *
 * CORS / proxy notes:
 *  - Lossless streams must be served with Access-Control-Allow-Origin (or routed
 *    through a same-origin proxy) so the Web Audio graph can read them; otherwise
 *    createMediaElementSource throws and playback falls back.
 *  - A custom backend can expose an endpoint like
 *      GET /resolve?artist=...&title=...  -> { url, format, sampleRate, bitrate, channels }
 *    and the provider below calls it. Keep secrets server-side; the browser only
 *    ever sees the resolved stream URL.
 */

export type LosslessFormat = "flac" | "alac" | "wav" | "pcm";

export interface ResolvedStream {
  url: string;
  format: LosslessFormat | string;
  sampleRate?: number;
  bitrate?: number; // kbps
  channels?: number;
  source: string; // provider name
}

export interface LosslessSourceProvider {
  readonly name: string;
  /** Whether this provider is configured and should be tried. */
  isConfigured(): boolean;
  /** Resolve a track to a lossless stream, or null if unavailable. */
  resolve(track: { title: string; artist: string; album?: string }): Promise<ResolvedStream | null>;
  /** Optional health check for the module endpoint. */
  healthCheck?(): Promise<{ ok: boolean; message: string }>;
}

export interface YouTubeMusicFallbackProvider {
  readonly name: "YouTube Music";
  /** Resolve a track to a YouTube video id (via YouTube Data API v3). */
  resolveVideoId(track: { title: string; artist: string }): Promise<string | null>;
}

/** A generic HTTP module provider: calls `${baseUrl}/resolve?...`. */
export class HttpLosslessSourceProvider implements LosslessSourceProvider {
  readonly name: string;
  constructor(private baseUrl: string, private headers: Record<string, string> = {}, name?: string) {
    this.name = name ?? "Lossless Module";
  }
  isConfigured() {
    return !!this.baseUrl && /^https?:\/\//.test(this.baseUrl);
  }
  async resolve(track: { title: string; artist: string; album?: string }): Promise<ResolvedStream | null> {
    if (!this.isConfigured()) return null;
    const url = new URL(this.baseUrl.replace(/\/+$/, "") + "/resolve");
    url.searchParams.set("title", track.title);
    url.searchParams.set("artist", track.artist);
    if (track.album) url.searchParams.set("album", track.album);
    try {
      const res = await fetch(url.toString(), { headers: this.headers });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<ResolvedStream> & { url?: string };
      if (!data.url) return null;
      return {
        url: data.url,
        format: data.format ?? "flac",
        sampleRate: data.sampleRate,
        bitrate: data.bitrate,
        channels: data.channels,
        source: this.name,
      };
    } catch {
      return null;
    }
  }
  async healthCheck() {
    try {
      const res = await fetch(this.baseUrl.replace(/\/+$/, "") + "/health", { headers: this.headers });
      return { ok: res.ok, message: res.ok ? "OK" : `HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : "Network error" };
    }
  }
}

/** Try providers in order; return first resolved stream. */
export async function resolveLossless(
  providers: LosslessSourceProvider[],
  track: { title: string; artist: string; album?: string }
): Promise<ResolvedStream | null> {
  for (const p of providers) {
    if (!p.isConfigured()) continue;
    try {
      const r = await p.resolve(track);
      if (r?.url) return r;
    } catch {
      /* try next */
    }
  }
  return null;
}
