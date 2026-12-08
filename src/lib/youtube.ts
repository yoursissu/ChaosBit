export interface YTVideo {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration?: string;
}

function apiKey(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return (env.VITE_YOUTUBE_API_KEY ?? localStorage.getItem("chaosbit:yt:key") ?? "").trim();
}

export function setYouTubeApiKey(key: string) {
  localStorage.setItem("chaosbit:yt:key", key.trim());
}

export function youTubeConfigured(): boolean {
  return apiKey().length > 0;
}

export async function searchYouTube(q: string, limit = 20): Promise<YTVideo[]> {
  const key = apiKey();
  if (!key) throw new Error("YouTube API key not configured (VITE_YOUTUBE_API_KEY).");
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("videoCategoryId", "10"); // Music
  url.searchParams.set("maxResults", String(limit));
  url.searchParams.set("q", q);
  url.searchParams.set("key", key);
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`YouTube search failed (${res.status})`);
  const data = (await res.json()) as { items?: { id: { videoId: string }; snippet: { title: string; channelTitle: string; thumbnails: { medium?: { url: string }; default?: { url: string } } } }[] };
  return (data.items ?? []).map((it) => ({
    id: it.id.videoId,
    title: it.snippet.title,
    channel: it.snippet.channelTitle,
    thumbnail: it.snippet.thumbnails.medium?.url ?? it.snippet.thumbnails.default?.url ?? "",
  }));
}