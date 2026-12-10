import { useEffect, useRef, useState } from "react";
import { Play, Plus, Heart, Clock, FolderOpen, ListMusic, Trash2, Sparkles, Shuffle, Wand2, Share2 } from "lucide-react";
import { buildQueueShareText, shareText } from "../lib/queueShare";
import type { Track } from "../types";
import { useApp } from "../state/store";
import { buildSmartPlaylistTracks, smartPlaylistLabel } from "../lib/smartPlaylists";
import type { PlaylistRule } from "../types";
import { useI18n } from "../i18n";
import { ArtworkCard, Section, Shelf } from "../components/Cards";
import { TrackList } from "../components/TrackList";
import { formatLongTime, shuffleArray } from "../lib/utils";
import { curatedMix, quickPicks } from "../lib/recommend";

/** Curated Mix + Quick Picks, both built from real likes and listening history. */
function MadeForYou() {
  const { liked, history, playTracks } = useApp();
  const [mix, setMix] = useState<Track[] | null>(null);
  const [picks, setPicks] = useState<Track[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    Promise.allSettled([curatedMix(liked, history), quickPicks(liked, history)]).then(([mixResult, picksResult]) => {
      if (cancelled) return;
      if (mixResult.status === "rejected" && picksResult.status === "rejected") {
        setFailed(true);
        setMix([]);
        setPicks([]);
        return;
      }
      setMix(mixResult.status === "fulfilled" ? mixResult.value : []);
      setPicks(picksResult.status === "fulfilled" ? picksResult.value : []);
    });
    return () => {
      cancelled = true;
    };
  }, [liked, history]);

  const loading = mix === null || picks === null;

  return (
    <section className="section made-for-you">
      <header className="section-head">
        <div>
          <h2>Made for you</h2>
          <p className="section-sub">Built from your likes and listening history</p>
        </div>
      </header>

      {loading ? (
        <Shelf>
          {[0, 1, 2].map((i) => (
            <div className="card" key={`mf-${i}`} aria-hidden="true">
              <div className="card-art skeleton" />
              <div className="card-meta">
                <div className="skeleton skeleton-line" />
              </div>
            </div>
          ))}
        </Shelf>
      ) : failed ? (
        <div className="empty-state">Couldn't load this right now.</div>
      ) : !mix?.length && !picks?.length ? (
        <div className="empty-state">Like a song or play something, and a mix appears here.</div>
      ) : (
        <>
          {mix && mix.length > 0 && (
            <Shelf>
              <div className="card curated-mix">
                <button
                  className="card-art"
                  onClick={() => playTracks(mix, 0, "Curated Mix")}
                  aria-label="Play Curated Mix"
                >
                  <span className="mix-face">
                    <Wand2 size={26} />
                  </span>
                  <span className="card-play">
                    <Play size={20} fill="currentColor" />
                  </span>
                </button>
                <div className="card-meta">
                  <button className="card-title" onClick={() => playTracks(mix, 0, "Curated Mix")}>Curated Mix</button>
                  <span className="card-sub static">{mix.length} tracks · today</span>
                </div>
              </div>
              <div className="card">
                <button
                  className="card-art"
                  onClick={() => playTracks(shuffleArray(mix), 0, "Curated Mix")}
                  aria-label="Shuffle Curated Mix"
                >
                  <span className="mix-face alt">
                    <Shuffle size={26} />
                  </span>
                  <span className="card-play">
                    <Play size={20} fill="currentColor" />
                  </span>
                </button>
                <div className="card-meta">
                  <button className="card-title" onClick={() => playTracks(shuffleArray(mix), 0, "Curated Mix")}>Shuffle Mix</button>
                  <span className="card-sub static">Same songs, new order</span>
                </div>
              </div>
            </Shelf>
          )}

          {picks && picks.length > 0 && (
            <div className="quick-picks">
              <div className="quick-picks-head">
                <Sparkles size={15} />
                <span>Quick Picks</span>
              </div>
              <TrackList tracks={picks} label="Quick Picks" compact showAlbum={false} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function LibraryView() {
  const { t } = useI18n();
  const { view, playlists, liked, history, localTracks, playLog, playCounts, navigate, createPlaylist, importFiles, playTracks, joinSharedPlaylist } = useApp();
  const [tab, setTab] = useState<"playlists" | "liked" | "recent" | "local">(
    view.query === "local" ? "local" : "playlists"
  );
  const [name, setName] = useState("");
  const [smartOpen, setSmartOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [selectedRule, setSelectedRule] = useState<PlaylistRule | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const knownTracks = new Map<string, any>();
  for (const t of [...liked, ...history, ...playlists.flatMap((p) => p.tracks), ...localTracks]) knownTracks.set(t.id, t);
  const smartCtx = { liked, history, playLog, playCounts, knownTracks };
  const smartPreviewCount = selectedRule ? buildSmartPlaylistTracks(selectedRule, smartCtx).length : 0;

  const topArtists = [...new Set([...liked, ...history].map((t) => t.artist))].slice(0, 12);
  const topGenres = [...new Set([...liked, ...history].map((t) => t.genre).filter(Boolean))].slice(0, 12) as string[];

  const emptyLibrary = !playlists.length && !liked.length && !history.length && !localTracks.length;
  if (emptyLibrary) {
    return (
      <div className="view view-library">
        <header className="view-head">
          <h1>Your library</h1>
        </header>
        <div className="empty-state">
          {t("library.empty")}
          <div style={{ marginTop: 12 }}>
            <button className="pill-btn accent" onClick={() => navigate({ type: "explore" })}>
              {t("library.browseMusic")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`view view-library${tab === "local" ? " view-local" : ""}`}>
      <header className="view-head">
        <h1>Your library</h1>
        <p>Everything you've liked, queued, saved and imported — stored on this device.</p>
      </header>

      <MadeForYou />

      <div className="tabs">
        <button className={tab === "playlists" ? "active" : ""} onClick={() => setTab("playlists")}>
          <ListMusic size={15} /> Playlists <em>{playlists.length}</em>
        </button>
        <button className={tab === "liked" ? "active" : ""} onClick={() => setTab("liked")}>
          <Heart size={15} /> Liked <em>{liked.length}</em>
        </button>
        <button className={tab === "recent" ? "active" : ""} onClick={() => setTab("recent")}>
          <Clock size={15} /> Recent <em>{history.length}</em>
        </button>
        <button className={tab === "local" ? "active" : ""} onClick={() => setTab("local")}>
          <FolderOpen size={15} /> Local <em>{localTracks.length}</em>
        </button>
      </div>

      {tab === "playlists" && (
        <>
          <div className="create-playlist">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) {
                  createPlaylist(name.trim());
                  setName("");
                }
              }}
              placeholder="Name a new playlist…"
              aria-label="New playlist name"
            />
            <button
              className="pill-btn accent"
              onClick={() => {
                if (name.trim()) {
                  createPlaylist(name.trim());
                  setName("");
                }
              }}
            >
              <Plus size={15} /> Create
            </button>
            <button className="pill-btn" onClick={() => setSmartOpen((v) => !v)}>
              Smart playlist
            </button>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              placeholder="Join shared playlist code"
              style={{ maxWidth: 220 }}
            />
            <button
              className="pill-btn"
              disabled={joinCode.length < 6}
              onClick={() => {
                void joinSharedPlaylist(joinCode).then((ok) => {
                  if (ok) setJoinCode("");
                });
              }}
            >
              Join
            </button>
          </div>

          {smartOpen && (
            <div className="create-playlist" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              {!selectedRule ? (
                <>
                  <button className="pill-btn" onClick={() => setSelectedRule({ type: "likedThisMonth" })}>
                    Liked this month
                  </button>
                  <button className="pill-btn" onClick={() => setSelectedRule({ type: "mostPlayed", period: "30d" })}>
                    Most played · 30 days
                  </button>
                  <button className="pill-btn" onClick={() => setSelectedRule({ type: "mostPlayed", period: "all" })}>
                    Most played · all time
                  </button>
                  <button className="pill-btn" onClick={() => setSelectedRule({ type: "recentlyPlayed" })}>
                    Recently played
                  </button>
                  <button className="pill-btn" onClick={() => setSelectedRule({ type: "forgottenFavorites" })}>
                    Forgotten favourites
                  </button>
                  {topArtists.map((artist) => (
                    <button key={artist} className="pill-btn" onClick={() => setSelectedRule({ type: "byArtist", artist })}>
                      By artist · {artist}
                    </button>
                  ))}
                  {topGenres.map((genre) => (
                    <button key={genre} className="pill-btn" onClick={() => setSelectedRule({ type: "byGenre", genre })}>
                      By genre · {genre}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <p style={{ margin: 0 }}>
                    {smartPlaylistLabel(selectedRule)} — {smartPreviewCount} songs
                  </p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      className="pill-btn accent"
                      onClick={() => {
                        createPlaylist(smartPlaylistLabel(selectedRule), [], selectedRule);
                        setSelectedRule(null);
                        setSmartOpen(false);
                      }}
                    >
                      Create smart playlist
                    </button>
                    <button className="pill-btn" onClick={() => setSelectedRule(null)}>
                      Back
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {playlists.length === 0 ? (
            <div className="empty-state">
              No playlists yet. Name one above, or add tracks from any list's “More” menu.
            </div>
          ) : (
            <div className="card-grid">
              {playlists.map((pl) => (
                <ArtworkCard
                  key={pl.id}
                  title={pl.name}
                  subtitle={pl.shared ? `${pl.tracks.length} tracks · Shared${pl.ownerName ? ` · by ${pl.ownerName}` : ""}` : pl.rule ? `${pl.tracks.length} songs · Updates itself · ${smartPlaylistLabel(pl.rule)}` : `${pl.tracks.length} tracks`}
                  artwork={pl.cover ?? pl.tracks[0]?.artwork}
                  onOpen={() => navigate({ type: "playlist", id: pl.id, title: pl.name })}
                  onPlay={() => pl.tracks.length && playTracks(pl.tracks, 0, pl.name)}
                />
              ))}
              {liked.length > 0 && (
                <ArtworkCard
                  title="Liked Songs"
                  subtitle={`${liked.length} tracks`}
                  artwork={liked[0]?.artwork}
                  onOpen={() => navigate({ type: "liked" })}
                  onPlay={() => playTracks(liked, 0, "Liked Songs")}
                />
              )}
            </div>
          )}
        </>
      )}

      {tab === "liked" && (
        <Section
          title="Liked songs"
          subtitle={`${liked.length} tracks · ${formatLongTime(liked.reduce((s, t) => s + t.duration, 0))}`}
          action={
            liked.length > 0 ? (
              <button className="pill-btn accent" onClick={() => playTracks(liked, 0, "Liked Songs")}>
                <Play size={14} fill="currentColor" /> Play
              </button>
            ) : undefined
          }
        >
          <TrackList tracks={liked} label="Liked Songs" emptyMessage="Tap the heart on any track to collect it here." />
        </Section>
      )}

      {tab === "recent" && (
        <Section title="Recently played" subtitle="Newest first">
          <TrackList tracks={history} label="Recently played" emptyMessage="Nothing played yet — start with Home." />
        </Section>
      )}

      {tab === "local" && (
        <Section
          title="Local files"
          subtitle="Imported from this device — they never leave it."
          action={
            <>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) importFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button className="pill-btn" onClick={() => fileRef.current?.click()}>
                <Plus size={14} /> Import audio
              </button>
            </>
          }
        >
          <TrackList tracks={localTracks} label="Local files" emptyMessage="No local files imported yet." />
        </Section>
      )}

      <div className="lib-footnote">
        <Trash2 size={13} /> Library data is saved in this browser. Clearing site data removes it.
      </div>
    </div>
  );
}

export function LikedView() {
  const { t } = useI18n();
  const { liked, playTracks, navigate } = useApp();
  const shufflePlay = () => playTracks(shuffleArray(liked), 0, "Liked Songs");
  return (
    <div className="view">
      <header className="page-header">
        <div className="page-art">
          {liked[0]?.artwork ? <img src={liked[0].artwork} alt="" /> : <div className="art-fallback" />}
        </div>
        <div className="page-head-text">
          <span className="eyebrow">Playlist</span>
          <h1>Liked Songs</h1>
          <p className="page-sub">{liked.length} tracks · {formatLongTime(liked.reduce((s, t) => s + t.duration, 0))}</p>
          {liked.length > 0 && (
            <div className="page-actions">
              <button className="pill-btn accent" onClick={() => playTracks(liked, 0, "Liked Songs")}>
                <Play size={15} fill="currentColor" /> Play
              </button>
              <button className="pill-btn" onClick={shufflePlay}>
                <Shuffle size={15} /> Shuffle
              </button>
            </div>
          )}
        </div>
      </header>
      {liked.length === 0 ? (
        <div className="empty-state">
          {t("liked.empty")}
          <div style={{ marginTop: 12 }}>
            <button className="pill-btn accent" onClick={() => navigate({ type: "explore" })}>
              {t("liked.discover")}
            </button>
          </div>
        </div>
      ) : (
        <TrackList tracks={liked} label="Liked Songs" emptyMessage="Tap the heart on any track to collect it here." />
      )}
    </div>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const { playlists, playTracks, removeTrackFromPlaylist, removeTrackFromSharedPlaylist, renamePlaylist, deletePlaylist, freezePlaylist, makePlaylistCollaborative, stopSharingPlaylist, userId, navigate, toast } = useApp();
  const pl = playlists.find((p) => p.id === id);
  const [editing, setEditing] = useState(false);

  if (!pl) {
    return (
      <div className="view">
        <div className="empty-state">This playlist no longer exists.</div>
        <button className="pill-btn" onClick={() => navigate({ type: "library" })}>
          Back to library
        </button>
      </div>
    );
  }

  return (
    <div className="view">
      <header className="page-header">
        <div className="page-art">
          {pl.cover ? <img src={pl.cover} alt="" /> : <div className="art-fallback" />}
        </div>
        <div className="page-head-text">
          <span className="eyebrow">Playlist</span>
          {editing ? (
            <input
              autoFocus
              className="title-input"
              defaultValue={pl.name}
              onBlur={(e) => {
                renamePlaylist(pl.id, e.target.value);
                setEditing(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
            />
          ) : (
            <h1 onDoubleClick={() => setEditing(true)} title="Double-click to rename">
              {pl.name}
            </h1>
          )}
          <p className="page-sub">
            {pl.tracks.length} tracks · {formatLongTime(pl.tracks.reduce((s, t) => s + t.duration, 0))}
            {pl.rule ? ` · Updates itself · ${smartPlaylistLabel(pl.rule)}` : ""}
          </p>
          <div className="page-actions">
            <button
              className="pill-btn accent"
              disabled={!pl.tracks.length}
              onClick={() => playTracks(pl.tracks, 0, pl.name)}
            >
              <Play size={15} fill="currentColor" /> Play
            </button>
            <button
              className="pill-btn"
              disabled={!pl.tracks.length}
              onClick={async () => {
                const { text, capped } = buildQueueShareText(pl.name, pl.tracks);
                await shareText(pl.name, text);
                toast(capped ? "Only the first 100 tracks were shared" : "Playlist ready to share");
              }}
            >
              <Share2 size={14} /> Share
            </button>
            {pl.rule && (
              <button
                className="pill-btn"
                onClick={() => {
                  freezePlaylist(pl.id);
                  toast(`Frozen “${pl.name}” as a regular playlist`);
                }}
              >
                Freeze as regular playlist
              </button>
            )}
            {!pl.shared && !pl.rule && (
              <button
                className="pill-btn"
                onClick={() => {
                  makePlaylistCollaborative(pl.id);
                }}
              >
                Make collaborative
              </button>
            )}
            {pl.shared && pl.ownerId === userId && (
              <button
                className="pill-btn"
                onClick={() => {
                  if (confirm(`Stop sharing “${pl.name}”?`)) stopSharingPlaylist(pl.id);
                }}
              >
                Stop sharing
              </button>
            )}
            {pl.shared && pl.sharedCode && (
              <button
                className="pill-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(pl.sharedCode!);
                  toast("Share code copied");
                }}
              >
                Code: {pl.sharedCode}
              </button>
            )}
            <button
              className="pill-btn"
              onClick={() => {
                if (confirm(`Delete playlist “${pl.name}”?`)) {
                  deletePlaylist(pl.id);
                  navigate({ type: "library" });
                }
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      </header>
      <TrackList
        tracks={pl.tracks}
        label={pl.name}
        onRemove={(t) => (pl.shared ? removeTrackFromSharedPlaylist(pl.id, t.id) : removeTrackFromPlaylist(pl.id, t.id))}
        emptyMessage={pl.rule ? "No songs match this rule yet" : "Empty playlist — add tracks from the “More” menu anywhere."}
      />
    </div>
  );
}
