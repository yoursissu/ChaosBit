import { useEffect, useMemo, useState } from "react";
import { Play, Compass } from "lucide-react";
import { GENRE_ROWS, loadGenreRow, type GenreRow } from "../lib/api";
import { useGeoCountry } from "../lib/geo";
import { loadRegionFeed, profileFor, type RegionLane } from "../lib/regionCatalog";
import type { Track } from "../types";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { curatedMix, timeOfDayMix, moodMixes, timeBandForHour, type MoodMix, type TimeBand } from "../lib/recommend";
import { MiniTrackCard, Section, Shelf, TrackCard } from "../components/Cards";
import { TopArtists } from "../components/TopArtists";

interface LoadedRow {
  row: GenreRow;
  tracks: Track[];
}

function useGenreRows(count: number) {
  const [rows, setRows] = useState<LoadedRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRows([]);
    setLoading(true);
    (async () => {
      // Load shelves one at a time so the catalog API never sees a burst.
      for (const row of GENRE_ROWS.slice(0, count)) {
        if (cancelled) return;
        try {
          const tracks = await loadGenreRow(row, 16);
          if (cancelled) return;
          if (tracks.length) {
            setRows((prev) => [...prev, { row, tracks }]);
            setLoading(false);
          }
        } catch {
          /* skip a shelf that failed to load */
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [count]);

  return { rows, loading };
}

/**
 * The Listen Now feed.
 *
 * The detected country decides what is requested (`country=` on the catalogue
 * call); no country name is shown. Until detection resolves the feed waits,
 * and if detection fails the global catalogue is used silently.
 */
function useRegionLanes() {
  const geo = useGeoCountry(true);
  const region = profileFor(geo.detection?.country ?? null);
  const [lanes, setLanes] = useState<RegionLane[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (geo.status === "loading" && !geo.detection) return;
    let cancelled = false;
    setLoading(true);
    setLanes([]);
    loadRegionFeed(region, 16)
      .then((feed) => {
        if (cancelled) return;
        setLanes(feed.lanes);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [region?.code, geo.status, geo.detection?.country]);

  return { lanes, loading, country: geo.detection?.country ?? null };
}

function SkeletonShelf() {
  return (
    <div className="shelf shelf-rect">
      {Array.from({ length: 6 }).map((_, i) => (
        <div className="card skeleton-card" key={i}>
          <div className="skeleton skeleton-art" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
        </div>
      ))}
    </div>
  );
}

export function Home() {
  const { playTracks, navigate, history, liked, toast, createPlaylist, playLog } = useApp();
  const { t } = useI18n();
  const { lanes, loading, country } = useRegionLanes();
  const featured = lanes[0];

  const [dailyTracks, setDailyTracks] = useState<Track[]>([]);
  const [moods, setMoods] = useState<MoodMix[]>([]);
  const [selectedBand, setSelectedBand] = useState<TimeBand>(() => timeBandForHour(new Date().getHours()));
  const [bandCache, setBandCache] = useState<Partial<Record<TimeBand, { tracks: Track[]; fallback: boolean }>>>({});

  useEffect(() => {
    setDailyTracks([]);
    setMoods([]);
    setBandCache({});
    setSelectedBand(timeBandForHour(new Date().getHours()));
    if (!liked.length && !history.length) return;
    let cancelled = false;
    (async () => {
      const daily = await curatedMix(liked, history, 20);
      const mood = await moodMixes(liked, history, playLog, 16);
      if (cancelled) return;
      setDailyTracks(daily);
      setMoods(mood);
    })();
    return () => { cancelled = true; };
  }, [liked, history, playLog]);

  useEffect(() => {
    if (!liked.length && !history.length) return;
    if (bandCache[selectedBand]) return;
    let cancelled = false;
    timeOfDayMix(liked, history, playLog, selectedBand, 20).then((res) => {
      if (cancelled) return;
      setBandCache((prev) => ({ ...prev, [selectedBand]: res }));
    });
    return () => { cancelled = true; };
  }, [selectedBand, liked, history, playLog, bandCache]);

  /** Ten songs from what the user already plays and likes. */
  const taste = useMemo(() => {
    const seen = new Set<string>();
    const list: Track[] = [];
    for (const track of [...liked, ...history]) {
      if (!track || seen.has(track.id)) continue;
      seen.add(track.id);
      list.push(track);
      if (list.length === 10) break;
    }
    return list;
  }, [liked, history]);

  return (
    <div className="view">
      <header className="home-head">
        <h1>Listen Now</h1>
      </header>

      <section className="hero">
        <span className="hero-rank" aria-hidden="true">01</span>
        <div className="hero-bg">
          {featured?.tracks[0]?.artwork && <img src={featured.tracks[0].artwork} alt="" />}
        </div>
        <div className="hero-grain" />
        <div className="hero-content">
          <span className="hero-chip">{featured?.title ?? "Curated mix"}</span>
          <span className="hero-eyebrow">Featured</span>
          <h1>{loading ? "Tuning the receivers…" : featured?.title ?? "Welcome to ChaosBit"}</h1>
          <p>
            {featured?.tracks[0]
              ? `${featured.tracks[0].title} — ${featured.tracks[0].artist}`
              : "Search the catalog, build a queue, and let the crossfade carry you."}
          </p>
          <div className="hero-actions">
            <button
              className="pill-btn accent"
              disabled={!featured}
              onClick={() => featured && playTracks(featured.tracks, 0, featured.title)}
            >
              <Play size={15} fill="currentColor" /> Play mix
            </button>
            <button className="pill-btn" onClick={() => navigate({ type: "explore" })}>
              <Compass size={15} /> Explore
            </button>
            <button
              className="pill-btn ghost"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href).then(
                  () => toast("Link copied"),
                  () => toast("Could not copy")
                );
              }}
            >
              Share
            </button>
          </div>
        </div>
      </section>

      {taste.length >= 3 && (
        <Section
          title="Trending to your taste"
          subtitle="Ten songs you already love"
          action={
            <button className="pill-btn ghost" onClick={() => playTracks(taste, 0, "Trending to your taste")}>
              <Play size={13} fill="currentColor" /> Play all
            </button>
          }
        >
          <Shelf className="shelf-3d">
            {taste.map((track, i) => (
              <TrackCard key={track.id} track={track} tracks={taste} index={i} rank={i + 1} />
            ))}
          </Shelf>
        </Section>
      )}

      {dailyTracks.length > 0 && (
        <Section
          title={t("mix.dailyMix")}
          subtitle={t("mix.why.daily")}
          action={
            <>
              <button className="pill-btn ghost" onClick={() => playTracks(dailyTracks, 0, t("mix.dailyMix"))}>
                <Play size={13} fill="currentColor" /> {t("player.play")}
              </button>
              <button className="pill-btn ghost" onClick={() => createPlaylist(t("mix.dailyMix"), dailyTracks)}>
                {t("common.save")}
              </button>
            </>
          }
        >
          <Shelf className="shelf-rect">
            {dailyTracks.map((track, i) => (
              <TrackCard key={`daily-${track.id}`} track={track} tracks={dailyTracks} index={i} />
            ))}
          </Shelf>
        </Section>
      )}

      {(liked.length > 0 || history.length > 0) && bandCache[selectedBand]?.tracks?.length ? (
        <Section
          title={`${t(`mix.band.${selectedBand}`)} ${t("mix.mix")}`}
          subtitle={bandCache[selectedBand]!.fallback ? t("mix.why.timeOfDayFallback") : t("mix.why.timeOfDay")}
          action={
            <>
              <button className="pill-btn ghost" onClick={() => playTracks(bandCache[selectedBand]!.tracks, 0, `${t(`mix.band.${selectedBand}`)} ${t("mix.mix")}`)}>
                <Play size={13} fill="currentColor" /> {t("player.play")}
              </button>
              <button className="pill-btn ghost" onClick={() => createPlaylist(`${t(`mix.band.${selectedBand}`)} ${t("mix.mix")}`, bandCache[selectedBand]!.tracks)}>
                {t("common.save")}
              </button>
            </>
          }
        >
          <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
            {(["morning", "evening", "night"] as TimeBand[]).map((b) => (
              <button
                key={b}
                className={`pill-btn ${selectedBand === b ? "accent" : "ghost"}`}
                onClick={() => setSelectedBand(b)}
              >
                {t(`mix.band.${b}`)}
              </button>
            ))}
          </div>
          <Shelf className="shelf-rect">
            {bandCache[selectedBand]!.tracks.map((track, i) => (
              <TrackCard key={`tod-${selectedBand}-${track.id}`} track={track} tracks={bandCache[selectedBand]!.tracks} index={i} />
            ))}
          </Shelf>
        </Section>
      ) : null}

      {moods.map((mix) => (
        <Section
          key={mix.id}
          title={mix.kind === "artist" ? `${t("mix.moreFrom")} ${mix.label}` : t("mix.genreStreak").replace("{genre}", mix.label)}
          subtitle={t(mix.whyKey)}
          action={
            <>
              <button className="pill-btn ghost" onClick={() => playTracks(mix.tracks, 0, mix.label)}>
                <Play size={13} fill="currentColor" /> {t("player.play")}
              </button>
              <button className="pill-btn ghost" onClick={() => createPlaylist(mix.label, mix.tracks)}>
                {t("common.save")}
              </button>
            </>
          }
        >
          <Shelf className="shelf-rect">
            {mix.tracks.map((track, i) => (
              <TrackCard key={`${mix.id}-${track.id}`} track={track} tracks={mix.tracks} index={i} />
            ))}
          </Shelf>
        </Section>
      ))}

      {history.length > 0 && (
        <Section title="Jump back in" subtitle="Slide to pick up where you left off">
          <Shelf className="jb-shelf">
            {history.slice(0, 12).map((track, i) => (
              <MiniTrackCard key={track.id} track={track} tracks={history} index={i} />
            ))}
          </Shelf>
        </Section>
      )}

      {loading ? (
        <Section title="Loading your feed" subtitle="Tuning the receivers">
          <SkeletonShelf />
        </Section>
      ) : lanes.length === 0 ? (
        <Section title="Nothing loaded yet" subtitle="The catalogue did not answer">
          <div className="empty-state">Couldn't load your feed — check your connection and try again.</div>
        </Section>
      ) : (
        lanes.map((lane) => (
          <Section
            key={lane.id}
            title={lane.title}
            subtitle={lane.subtitle}
            action={
              <button className="pill-btn ghost" onClick={() => playTracks(lane.tracks, 0, lane.title)}>
                <Play size={13} fill="currentColor" /> Play all
              </button>
            }
          >
            <Shelf className="shelf-rect">
              {lane.tracks.map((track, i) => (
                <TrackCard key={`${lane.id}-${track.id}`} track={track} tracks={lane.tracks} index={i} />
              ))}
            </Shelf>
          </Section>
        ))
      )}

      <TopArtists limit={10} country={country} />
    </div>
  );
}

export function Explore() {
  const { navigate, playTracks } = useApp();
  const { rows, loading } = useGenreRows(GENRE_ROWS.length);

  return (
    <div className="view">
      <header className="view-head">
        <h1>Explore</h1>
        <p>Eight constellations of sound, pulled live from the catalog.</p>
      </header>

      {loading && <SkeletonShelf />}

      <div className="genre-grid">
        {rows.map(({ row, tracks }) => (
          <button
            key={row.id}
            className="genre-card"
            onClick={() => navigate({ type: "search", query: row.terms[0], title: row.title })}
          >
            <div className="genre-art">
              {tracks[0]?.artwork && <img src={tracks[0].artwork} alt="" />}
              <span className="genre-play" onClick={(e) => { e.stopPropagation(); playTracks(tracks, 0, row.title); }}>
                <Play size={16} fill="currentColor" />
              </span>
            </div>
            <strong>{row.title}</strong>
            <span>{row.subtitle}</span>
          </button>
        ))}
      </div>

      {rows.map(({ row, tracks }) => (
        <Section key={`row-${row.id}`} title={row.title} subtitle={row.subtitle}>
          <Shelf>
            {tracks.slice(0, 10).map((track, i) => (
              <TrackCard key={`${row.id}-${track.id}`} track={track} tracks={tracks} index={i} />
            ))}
          </Shelf>
        </Section>
      ))}
    </div>
  );
}
