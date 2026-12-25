import { useEffect, useRef, useState } from "react";
import { Search as SearchIcon, Play, X, Loader, Mic2 } from "lucide-react";
import { searchEverything, searchTracks } from "../lib/api";
import { searchCachedLyrics } from "../lib/lyrics";
import { useGeoCountry } from "../lib/geo";
import { languageName, profileFor } from "../lib/regionCatalog";
import type { AlbumRef, ArtistRef, Track } from "../types";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { TrackList } from "../components/TrackList";
import { ArtworkCard, Section, Shelf } from "../components/Cards";

const RECENT_KEY = "chaosbit:recent-searches";

export function SearchView() {
  const { t } = useI18n();
  const { view, playTracks, navigate } = useApp();
  const geo = useGeoCountry(true);
  const country = geo.detection?.country ?? null;
  const region = profileFor(country);
  const languages = (region?.languages ?? []).filter((l) => l !== "en").slice(0, 6);
  const [lang, setLang] = useState<string | null>(null);
  const [term, setTerm] = useState(view.query ?? "");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [lyricHits, setLyricHits] = useState<{ track: Track; line: string }[]>([]);
  const [artists, setArtists] = useState<ArtistRef[]>([]);
  const [albums, setAlbums] = useState<AlbumRef[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (view.query !== undefined) setTerm(view.query);
  }, [view.query]);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setTracks([]);
      setArtists([]);
      setAlbums([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const id = window.setTimeout(async () => {
      try {
        // The detected country is a request parameter: local artists and songs
        // come back from that storefront and are shown first.
        const [result, local, language] = await Promise.all([
          searchEverything(q, country ?? undefined),
          country ? searchTracks(q, 25, country).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
          lang && country ? searchTracks(q, 20, country, lang).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
        ]);
        if (cancelled) return;
        const seen = new Set<string>();
        const merged: Track[] = [];
        for (const t of [...language, ...local, ...result.tracks]) {
          if (seen.has(t.id)) continue;
          seen.add(t.id);
          merged.push(t);
        }
        setTracks(merged);
        setArtists(result.artists.slice(0, 8));
        setAlbums(result.albums.slice(0, 8));
        setRecent((prev) => {
          const next = [q, ...prev.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 8);
          try {
            localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          } catch {
            /* ignore */
          }
          return next;
        });
      } catch (e) {
        if (!cancelled) {
          console.warn("Search failed", e);
          setError("Couldn't load this right now. Check your connection and try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 380);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [term, country, lang]);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setLyricHits([]);
      return;
    }
    let cancelled = false;
    void searchCachedLyrics(q).then((hits) => {
      if (!cancelled) setLyricHits(hits);
    });
    return () => {
      cancelled = true;
    };
  }, [term]);

  const hasResults = tracks.length > 0 || albums.length > 0 || artists.length > 0 || lyricHits.length > 0;

  return (
    <div className="view">
      <div className="search-bar">
        <SearchIcon size={18} className="search-icon" />
        <input
          ref={inputRef}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search songs, artists, albums…"
          aria-label="Search"
        />
        {loading && <Loader size={16} className="spin" />}
        {term && (
          <button className="icon-btn" onClick={() => setTerm("")} aria-label="Clear search">
            <X size={16} />
          </button>
        )}
      </div>

      {term.trim().length >= 2 && languages.length > 0 && (
        <Section title="Language" subtitle="Narrow the songs, not the artist search">
          <div className="chip-row">
            <button className={`chip ${lang === null ? "on" : ""}`} onClick={() => setLang(null)}>
              Any
            </button>
            {languages.map((code) => (
              <button
                key={code}
                className={`chip ${lang === code ? "on" : ""}`}
                onClick={() => setLang(lang === code ? null : code)}
              >
                {languageName(code)}
              </button>
            ))}
          </div>
        </Section>
      )}

      {!term && (
        <>
          <Section title="Browse orbitals" subtitle="Pick a direction">
            <div className="chip-row">
              {["Lo-fi", "Synthwave", "Hip hop", "Jazz", "Ambient", "Rock", "R&B", "Classical", "Drum & bass", "Indie"].map(
                (chip) => (
                  <button key={chip} className="chip" onClick={() => setTerm(chip)}>
                    {chip}
                  </button>
                )
              )}
            </div>
          </Section>
          {recent.length > 0 && (
            <Section title="Recent searches">
              <div className="chip-row">
                {recent.map((r) => (
                  <button key={r} className="chip ghost" onClick={() => setTerm(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </Section>
          )}
          <div className="search-hint">
            <Mic2 size={16} /> Tip: lyrics for the current track live in Now Playing.
          </div>
        </>
      )}

      {error && <div className="error-box">{error}</div>}

      {hasResults && (
        <>
          {tracks[0] && (
            <div className="top-result">
              <div>
                <span className="eyebrow">Top result</span>
                <h2>{tracks[0].title}</h2>
                <p>{tracks[0].artist}</p>
              </div>
              <div className="top-result-art">
                {tracks[0].artwork ? <img src={tracks[0].artwork} alt="" /> : <div className="art-fallback" />}
              </div>
              <button className="pill-btn accent" onClick={() => playTracks(tracks, 0, `Search: ${term}`)}>
                <Play size={15} fill="currentColor" /> Play
              </button>
            </div>
          )}

          {tracks.length > 0 && (
            <Section
              title="Songs"
              action={
                <button className="pill-btn ghost" onClick={() => playTracks(tracks, 0, `Search: ${term}`)}>
                  <Play size={13} fill="currentColor" /> Play all
                </button>
              }
            >
              <TrackList tracks={tracks.slice(0, 20)} label={`Search: ${term}`} compact />
            </Section>
          )}

          {artists.length > 0 && (
            <Section title="Artists">
              <Shelf>
                {artists.map((a) => (
                  <ArtworkCard
                    key={a.id}
                    round
                    title={a.name}
                    subtitle="Artist"
                    artwork={a.artwork}
                    onOpen={() => navigate({ type: "artist", id: a.id, query: a.name, title: a.name })}
                  />
                ))}
              </Shelf>
            </Section>
          )}

          {albums.length > 0 && (
            <Section title="Albums">
              <Shelf>
                {albums.map((al) => (
                  <ArtworkCard
                    key={al.id}
                    title={al.name}
                    subtitle={al.artist}
                    artwork={al.artwork}
                    onOpen={() => navigate({ type: "album", id: al.id, title: al.name })}
                  />
                ))}
              </Shelf>
            </Section>
          )}

          {lyricHits.length > 0 && (
            <Section title="Lyrics" subtitle="Searching your saved lyrics">
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {lyricHits.map((h) => (
                  <li key={h.track.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--track)" }}>
                    <button
                      className="row-artist"
                      onClick={() => playTracks([h.track], 0, h.track.title)}
                      style={{ display: "block", textAlign: "left" }}
                    >
                      <strong>{h.track.title}</strong> <em>· {h.track.artist}</em>
                      <div style={{ fontSize: 12, opacity: 0.7 }}>…{h.line}…</div>
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}

      {!loading && term.trim().length >= 2 && !hasResults && !error && (
        <div className="empty-state">{t("search.noResults")} “{term}” — {t("search.noResultsHint")}</div>
      )}
    </div>
  );
}
