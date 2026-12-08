import { useEffect, useState } from "react";
import { Play, Search as SearchIcon, Loader, X, LogIn, LogOut } from "lucide-react";
import { useApp } from "../state/store";
import {
  spotifyConfigured,
  setSpotifyClientId,
  readSpotifySession,
  clearSpotifySession,
  startSpotifySignIn,
  completeSpotifySignIn,
  getSpotifyProfile,
  getSpotifyPlaylists,
  getSpotifyLikedSongs,
  searchSpotifyTracks,
  type SpotifyUser,
  type SpotifyPlaylist,
  type SpotifyTrack,
} from "../lib/spotify";

export function SpotifyView() {
  const { toast } = useApp();
  const [clientId, setClientId] = useState("");
  const [session, setSession] = useState(readSpotifySession());
  const [profile, setProfile] = useState<SpotifyUser | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [liked, setLiked] = useState<SpotifyTrack[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SpotifyTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const outcome = await completeSpotifySignIn().catch((err: unknown) => ({ error: err instanceof Error ? err.message : "Sign-in failed" }));
      if (cancelled || !outcome) return;
      if ("error" in outcome) {
        toast(outcome.error);
        return;
      }
      setSession(outcome);
      toast("Signed in to Spotify");
    })();
    return () => {
      cancelled = true;
    };
  }, [toast]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void (async () => {
      try {
        const [p, pls, lk] = await Promise.all([getSpotifyProfile(), getSpotifyPlaylists(), getSpotifyLikedSongs()]);
        if (cancelled) return;
        setProfile(p);
        setPlaylists(pls);
        setLiked(lk);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load Spotify data");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (search.trim().length < 2 || !session) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const id = window.setTimeout(async () => {
      try {
        const r = await searchSpotifyTracks(search.trim(), 20);
        if (!cancelled) setResults(r);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Search failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [search, session]);

  const saveClientId = () => {
    setSpotifyClientId(clientId);
    toast("Spotify client ID saved");
  };

  const signOut = () => {
    clearSpotifySession();
    setSession(null);
    setProfile(null);
    setPlaylists([]);
    setLiked([]);
    toast("Signed out of Spotify");
  };

  if (!spotifyConfigured() && !session) {
    return (
      <div className="view">
        <header className="view-head">
          <h1>Spotify</h1>
          <p>Connect your Spotify account to browse playlists and Liked Songs.</p>
        </header>
        <section className="settings-card">
          <h2>Setup</h2>
          <p className="settings-note">
            Create a Spotify app in the Spotify Developer Dashboard, add this site's origin as a redirect URI, then paste
            the Client ID here (or set VITE_SPOTIFY_CLIENT_ID and rebuild).
          </p>
          <div className="setting-row">
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Spotify Client ID"
              style={{ flex: 1 }}
            />
            <button className="pill-btn accent" onClick={saveClientId} disabled={!clientId.trim()}>
              Save
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="view">
        <header className="view-head">
          <h1>Spotify</h1>
          <p>Connect your Spotify account to browse playlists and Liked Songs.</p>
        </header>
        <section className="settings-card">
          <div className="setting-row">
            <span className="setting-text">
              <strong>Sign in with Spotify</strong>
              <em>Browse playlists and Liked Songs. Playback requires Spotify Premium + the Web Playback SDK (not wired).</em>
            </span>
            <button className="pill-btn accent" onClick={() => void startSpotifySignIn().catch((e) => toast(e instanceof Error ? e.message : "Sign-in failed"))}>
              <LogIn size={14} /> Continue with Spotify
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="view">
      <header className="view-head">
        <h1>Spotify</h1>
        <p>{profile ? `Signed in as ${profile.display_name}` : "Loading…"}</p>
      </header>
      <div className="setting-row">
        <button className="pill-btn" onClick={signOut}>
          <LogOut size={14} /> Sign out
        </button>
      </div>
      {error && <div className="yt-error">{error}</div>}

      <div className="yt-search" style={{ marginTop: 12 }}>
        <SearchIcon size={16} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Spotify tracks" />
        {loading && <Loader size={16} className="spin" />}
        {search && (
          <button className="icon-btn" onClick={() => setSearch("")} aria-label="Clear">
            <X size={16} />
          </button>
        )}
      </div>

      {results.length > 0 && (
        <section className="settings-card">
          <h2>Search results</h2>
          {results.map((t) => (
            <div key={t.id} className="setting-row">
              <span className="setting-text">
                <strong>{t.name}</strong>
                <em>{t.artists.map((a) => a.name).join(", ")} · {t.album.name}</em>
              </span>
              {t.external_urls?.spotify && (
                <a className="pill-btn ghost" href={t.external_urls.spotify} target="_blank" rel="noreferrer">
                  <Play size={13} /> Open
                </a>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="settings-card">
        <h2>Your playlists</h2>
        {playlists.length === 0 && <p className="settings-note">No playlists found.</p>}
        {playlists.map((p) => (
          <div key={p.id} className="setting-row">
            <span className="setting-text">
              <strong>{p.name}</strong>
              <em>{p.tracks?.total ?? 0} tracks{p.description ? ` · ${p.description}` : ""}</em>
            </span>
            {p.external_urls?.spotify && (
              <a className="pill-btn ghost" href={p.external_urls.spotify} target="_blank" rel="noreferrer">
                Open
              </a>
            )}
          </div>
        ))}
      </section>

      <section className="settings-card">
        <h2>Liked Songs</h2>
        {liked.length === 0 && <p className="settings-note">No liked songs.</p>}
        {liked.map((t) => (
          <div key={t.id} className="setting-row">
            <span className="setting-text">
              <strong>{t.name}</strong>
              <em>{t.artists.map((a) => a.name).join(", ")}</em>
            </span>
            {t.external_urls?.spotify && (
              <a className="pill-btn ghost" href={t.external_urls.spotify} target="_blank" rel="noreferrer">
                Open
              </a>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}