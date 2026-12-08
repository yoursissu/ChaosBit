import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Play,
  Shuffle,
  Star,
  Plus,
  Share2,
  UserRound,
  Loader,
} from "lucide-react";
import {
  lookupArtist,
  lookupCollections,
  lookupTracks,
  lookupVideos,
  searchEverything,
  searchTracks,
  type CollectionRef,
  type VideoRef,
} from "../lib/api";
import type { ArtistRef, Track } from "../types";
import { useApp } from "../state/store";
import { ArtworkCard, Section, Shelf } from "../components/Cards";
import { TrackList } from "../components/TrackList";

function SkeletonCard() {
  return (
    <div className="card">
      <div className="card-art" style={{ background: "rgba(255,255,255,0.06)" }} />
      <div className="card-meta">
        <div style={{ height: 12, width: "70%", background: "rgba(255,255,255,0.08)", borderRadius: 6 }} />
        <div style={{ height: 10, width: "50%", background: "rgba(255,255,255,0.05)", borderRadius: 6, marginTop: 6 }} />
      </div>
    </div>
  );
}

function VideoCard({ video, artist }: { video: VideoRef; artist: string }) {
  return (
    <div className="card" style={{ width: 240 }}>
      <button
        className="card-art"
        style={{ aspectRatio: "16 / 9", borderRadius: 12 }}
        onClick={() => {
          if (video.url) window.open(video.url, "_blank", "noopener,noreferrer");
        }}
        aria-label={`Open ${video.title}`}
      >
        {video.thumbnail ? <img src={video.thumbnail} alt="" loading="lazy" /> : <div className="art-fallback" />}
      </button>
      <div className="card-meta">
        <button
          className="card-title"
          onClick={() => {
            if (video.url) window.open(video.url, "_blank", "noopener,noreferrer");
          }}
        >
          {video.title}
        </button>
        <span className="card-sub static">{artist} · Video</span>
      </div>
    </div>
  );
}

export function ArtistView({ id, query, title }: { id?: string; query?: string; title?: string }) {
  const { navigate, goBack, playTracks, account, artistPlays, playlists: userPlaylists } = useApp();
  const name = title ?? query ?? "Artist";

  const [artistId, setArtistId] = useState<string | undefined>(id);
  const [genre, setGenre] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [topSongs, setTopSongs] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<CollectionRef[]>([]);
  const [singles, setSingles] = useState<CollectionRef[]>([]);
  const [videos, setVideos] = useState<VideoRef[]>([]);
  const [live, setLive] = useState<VideoRef[]>([]);
  const [similar, setSimilar] = useState<ArtistRef[]>([]);
  const [followed, setFollowed] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("chaosbit:followed-artists");
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      return list.includes(id ?? name);
    } catch {
      return false;
    }
  });
  const [bioExpanded, setBioExpanded] = useState(false);

  useEffect(() => {
    if (id) {
      setArtistId(id);
      return;
    }
    let cancelled = false;
    searchTracks(name, 1)
      .then((tracks) => {
        if (cancelled) return;
        if (tracks[0]?.artistId) setArtistId(tracks[0].artistId);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, name]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      try {
        if (artistId) {
          const details = await lookupArtist(artistId);
          if (!cancelled && details?.genre) setGenre(details.genre);
        }
        const topPromise = artistId
          ? lookupTracks(artistId, 20).catch(() => searchTracks(name, 20))
          : searchTracks(name, 20);
        const colsPromise = artistId ? lookupCollections(artistId, 50) : Promise.resolve([] as CollectionRef[]);
        const vidsPromise = artistId ? lookupVideos(artistId, 20) : Promise.resolve([] as VideoRef[]);
        const searchPromise = searchEverything(name);
        const [top, cols, vids, searchRes] = await Promise.all([topPromise, colsPromise, vidsPromise, searchPromise]);
        if (cancelled) return;
        setTopSongs(top.slice(0, 5));
        setAlbums(cols.filter((c) => c.type === "Album"));
        setSingles(cols.filter((c) => c.type === "Single" || c.type === "EP"));
        const musicVideos = vids.filter((v) => v.kind === "music-video");
        const liveVideos = vids.filter((v) => v.kind !== "music-video");
        setVideos(musicVideos.length ? musicVideos : vids);
        setLive(liveVideos);
        const others = (searchRes.artists ?? []).filter((a) => a.name.toLowerCase() !== name.toLowerCase()).slice(0, 8);
        setSimilar(others);
      } catch {
        if (!cancelled) setTopSongs([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [artistId, name]);

  const artistPlaylists = useMemo(() => {
    return userPlaylists
      .filter((pl) => pl.tracks.some((t) => t.artist.toLowerCase() === name.toLowerCase()))
      .map((pl) => ({ id: pl.id, name: pl.name, cover: pl.cover, owner: account?.name ?? "You" }));
  }, [userPlaylists, name, account]);

  const recentRelease = useMemo(() => {
    const all = [...albums, ...singles];
    if (!all.length) return null;
    return all.slice().sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""))[0];
  }, [albums, singles]);

  const heroArt = topSongs[0]?.artwork || albums[0]?.artwork || singles[0]?.artwork || "";

  const toggleFollow = () => {
    try {
      const raw = localStorage.getItem("chaosbit:followed-artists");
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      const key = artistId ?? name;
      const next = followed ? list.filter((x) => x !== key) : [...list, key];
      localStorage.setItem("chaosbit:followed-artists", JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setFollowed((f) => !f);
  };

  const shufflePlay = () => {
    if (!topSongs.length) return;
    const shuffled = [...topSongs].sort(() => Math.random() - 0.5);
    playTracks(shuffled, 0, `${name} (shuffled)`);
  };

  const plays = artistPlays[name] ?? 0;

  return (
    <div className="artist-page" style={{ background: "#2B2F2E", minHeight: "100%", color: "#fff" }}>
      <div className="artist-hero" style={{ position: "relative", height: "55vh", minHeight: 360, overflow: "hidden" }}>
        {heroArt ? (
          <img src={heroArt} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div style={{ position: "absolute", inset: 0, background: "#1a1d1c" }} />
        )}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, #2B2F2E 0%, rgba(43,47,46,0.55) 45%, rgba(0,0,0,0.25) 100%)" }} />
        <button
          onClick={() => goBack()}
          aria-label="Back"
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            width: 40,
            height: 40,
            borderRadius: "50%",
            background: "rgba(0,0,0,0.45)",
            color: "#fff",
            display: "grid",
            placeItems: "center",
            border: "1px solid rgba(255,255,255,0.12)",
            zIndex: 2,
          }}
        >
          <ArrowLeft size={18} />
        </button>
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            borderRadius: 999,
            background: "rgba(0,0,0,0.45)",
            border: "1px solid rgba(255,255,255,0.12)",
            zIndex: 2,
          }}
        >
          <button aria-label="Share" style={{ color: "#fff", display: "grid", placeItems: "center" }}>
            <Share2 size={16} />
          </button>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              overflow: "hidden",
              background: "rgba(255,255,255,0.15)",
              display: "grid",
              placeItems: "center",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {account?.avatar ? (
              <img src={account.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              (account?.name?.[0] ?? <UserRound size={14} />)
            )}
          </div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: "22%", textAlign: "center", zIndex: 2, padding: "0 16px" }}>
          <h1 style={{ fontSize: "clamp(48px, 12vw, 96px)", fontWeight: 900, letterSpacing: "-0.04em", margin: 0, lineHeight: 1 }}>
            {name}
          </h1>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 24, display: "flex", justifyContent: "center", gap: 20, zIndex: 2 }}>
          <button
            onClick={shufflePlay}
            aria-label="Shuffle"
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              border: "2px solid rgba(255,255,255,0.4)",
              background: "rgba(0,0,0,0.35)",
              color: "#fff",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Shuffle size={20} />
          </button>
          <button
            onClick={() => topSongs.length && playTracks(topSongs, 0, name)}
            aria-label="Play"
            style={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              border: "none",
              background: "#FF4D6D",
              color: "#fff",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 8px 24px rgba(255,77,109,0.35)",
            }}
          >
            <Play size={28} fill="currentColor" />
          </button>
          <button
            onClick={toggleFollow}
            aria-label="Favourite"
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              border: "2px solid rgba(255,255,255,0.4)",
              background: followed ? "#FF4D6D" : "rgba(0,0,0,0.35)",
              color: "#fff",
              display: "grid",
              placeItems: "center",
            }}
          >
            <Star size={20} fill={followed ? "currentColor" : "none"} />
          </button>
        </div>
      </div>

      <div style={{ padding: "20px 16px 120px", maxWidth: 960, margin: "0 auto" }}>
        {recentRelease && (
          <button
            onClick={() => navigate({ type: "album", id: recentRelease.id, title: recentRelease.name })}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              width: "100%",
              padding: 12,
              borderRadius: 20,
              background: "#1E1E26",
              border: "1px solid rgba(255,255,255,0.08)",
              marginBottom: 24,
              textAlign: "left",
            }}
          >
            <img src={recentRelease.artwork} alt="" style={{ width: 72, height: 72, borderRadius: 12, objectFit: "cover", background: "#2a2a32" }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: "#9CA3AF" }}>
                {recentRelease.type} · {recentRelease.releaseDate?.slice(0, 4) ?? "2026"}
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#fff", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {recentRelease.name.toUpperCase()}
              </div>
              <div style={{ fontSize: 12, color: "#9CA3AF", marginTop: 2 }}>Recent {recentRelease.type}</div>
            </div>
            <button
              onClick={(e) => e.stopPropagation()}
              aria-label="Add to library"
              style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.25)",
                background: "transparent",
                color: "#fff",
                display: "grid",
                placeItems: "center",
              }}
            >
              <Plus size={18} />
            </button>
          </button>
        )}

        <Section title="Top songs">
          {loading ? (
            <div className="empty-state"><Loader size={16} className="spin" /> Loading…</div>
          ) : topSongs.length ? (
            <TrackList tracks={topSongs} label={name} compact emptyMessage="No top songs yet." />
          ) : (
            <div className="empty-state">No top songs yet.</div>
          )}
        </Section>

        <Section title="Albums" action={<button className="pill-btn ghost">Show all</button>}>
          {loading ? (
            <Shelf>{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</Shelf>
          ) : albums.length ? (
            <Shelf>
              {albums.map((al) => (
                <ArtworkCard
                  key={al.id}
                  title={al.name}
                  subtitle={`${al.type} · ${al.releaseDate?.slice(0, 4) ?? ""}`}
                  artwork={al.artwork}
                  onOpen={() => navigate({ type: "album", id: al.id, title: al.name })}
                />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No albums yet.</div>
          )}
        </Section>

        <Section title="Singles & EPs" action={<button className="pill-btn ghost">Show all</button>}>
          {loading ? (
            <Shelf>{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</Shelf>
          ) : singles.length ? (
            <Shelf>
              {singles.map((s) => (
                <ArtworkCard
                  key={s.id}
                  title={s.name}
                  subtitle={`${s.type} · ${s.releaseDate?.slice(0, 4) ?? ""}`}
                  artwork={s.artwork}
                  onOpen={() => navigate({ type: "album", id: s.id, title: s.name })}
                />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No singles yet.</div>
          )}
        </Section>

        <Section title="Videos" action={<button className="pill-btn ghost">Show all</button>}>
          {loading ? (
            <Shelf>{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</Shelf>
          ) : videos.length ? (
            <Shelf>
              {videos.map((v) => (
                <VideoCard key={v.id} video={v} artist={name} />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No videos yet.</div>
          )}
        </Section>

        <Section title="Live performances" action={<button className="pill-btn ghost">Show all</button>}>
          {loading ? (
            <Shelf>{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</Shelf>
          ) : live.length ? (
            <Shelf>
              {live.map((v) => (
                <VideoCard key={v.id} video={v} artist={name} />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No live performances yet.</div>
          )}
        </Section>

        <Section title="Featured on" action={<button className="pill-btn ghost">Show all</button>}>
          <div className="empty-state">No features yet.</div>
        </Section>

        <Section title={`Playlists by ${name}`} action={<button className="pill-btn ghost">Show all</button>}>
          {artistPlaylists.length ? (
            <Shelf>
              {artistPlaylists.map((pl) => (
                <ArtworkCard
                  key={pl.id}
                  title={pl.name}
                  subtitle={`Playlist · ${pl.owner}`}
                  artwork={pl.cover}
                  onOpen={() => navigate({ type: "playlist", id: pl.id, title: pl.name })}
                />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No playlists yet.</div>
          )}
        </Section>

        <Section title="Fans might also like" action={<button className="pill-btn ghost">Show all</button>}>
          {similar.length ? (
            <Shelf>
              {similar.map((a) => (
                <ArtworkCard
                  key={a.id}
                  round
                  title={a.name}
                  subtitle="Artist"
                  artwork={a.artwork}
                  onOpen={() => navigate({ type: "artist", id: a.id, title: a.name, query: a.name })}
                />
              ))}
            </Shelf>
          ) : (
            <div className="empty-state">No similar artists yet.</div>
          )}
        </Section>

        <Section title="About the artist">
          <p
            style={{
              color: "#9CA3AF",
              lineHeight: 1.6,
              display: "-webkit-box",
              WebkitLineClamp: bioExpanded ? "unset" : 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {genre ? `${name} — ${genre}. ` : ""}No additional bio available yet.
          </p>
          <button className="pill-btn ghost" onClick={() => setBioExpanded((b) => !b)}>
            {bioExpanded ? "Less" : "More"}
          </button>
          <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                fontSize: 13,
              }}
            >
              <UserRound size={14} /> {plays} plays
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                fontSize: 13,
              }}
            >
              ~ {plays} monthly listeners
            </span>
          </div>
        </Section>
      </div>
    </div>
  );
}
