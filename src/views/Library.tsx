import { useRef, useState } from "react";
import { Play, Plus, Heart, Clock, FolderOpen, ListMusic, Trash2 } from "lucide-react";
import { useApp } from "../state/store";
import { ArtworkCard, Section } from "../components/Cards";
import { TrackList } from "../components/TrackList";
import { formatLongTime } from "../lib/utils";

export function LibraryView() {
  const { view, playlists, liked, history, localTracks, navigate, createPlaylist, importFiles, playTracks } = useApp();
  const [tab, setTab] = useState<"playlists" | "liked" | "recent" | "local">(
    view.query === "local" ? "local" : "playlists"
  );
  const [name, setName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className={`view view-library${tab === "local" ? " view-local" : ""}`}>
      <header className="view-head">
        <h1>Your library</h1>
        <p>Everything you've liked, queued, saved and imported — stored on this device.</p>
      </header>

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
          </div>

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
                  subtitle={`${pl.tracks.length} tracks`}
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
  const { liked, playTracks } = useApp();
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
            <button className="pill-btn accent" onClick={() => playTracks(liked, 0, "Liked Songs")}>
              <Play size={15} fill="currentColor" /> Play
            </button>
          )}
        </div>
      </header>
      <TrackList tracks={liked} label="Liked Songs" emptyMessage="Tap the heart on any track to collect it here." />
    </div>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const { playlists, playTracks, removeTrackFromPlaylist, renamePlaylist, deletePlaylist, navigate } = useApp();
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
        onRemove={(t) => removeTrackFromPlaylist(pl.id, t.id)}
        emptyMessage="Empty playlist — add tracks from the “More” menu anywhere."
      />
    </div>
  );
}
