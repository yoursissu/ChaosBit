import { useState } from "react";
import {
  Play,
  Pause,
  Heart,
  MoreHorizontal,
  Download,
  ListPlus,
  Trash2,
  Plus,
  Check,
  CloudDownload,
  Radio,
} from "lucide-react";
import type { Track } from "../types";
import { useApp, usePlayback } from "../state/store";
import { formatTime } from "../lib/utils";
import { trackCredits } from "../lib/artists";

interface Props {
  tracks: Track[];
  label?: string;
  onRemove?: (track: Track) => void;
  showAlbum?: boolean;
  showIndex?: boolean;
  emptyMessage?: string;
  compact?: boolean;
}

export function TrackList({
  tracks,
  label = "Queue",
  onRemove,
  showAlbum = true,
  showIndex = true,
  emptyMessage = "Nothing here yet.",
  compact = false,
}: Props) {
  const {
    playTracks,
    currentTrack,
    isLiked,
    toggleLike,
    addToQueue,
    addToRoomQueue,
    room,
    playNext,
    startRadio,
    playlists,
    addTrackToPlaylist,
    createPlaylist,
    downloads,
    downloadTrack,
    removeDownload,
    toggle,
    palette,
    navigate,
  } = useApp();
  const snap = usePlayback();
  const [menu, setMenu] = useState<string | null>(null);
  const [submenu, setSubmenu] = useState(false);

  if (!tracks.length) {
    return <div className="empty-state">{emptyMessage}</div>;
  }

  return (
    <div className={`track-list ${compact ? "compact" : ""}`} style={{ ["--row-accent" as string]: palette.accent }}>
      <div className={`track-head ${showAlbum ? "with-album" : ""}`}>
        {showIndex && <span className="col-index">#</span>}
        <span className="col-title">Title</span>
        {showAlbum && <span className="col-album">Album</span>}
        <span className="col-actions" />
        <span className="col-time">Time</span>
      </div>
      {tracks.map((track, i) => {
        const active = currentTrack?.id === track.id;
        const playing = active && snap.playing;
        const liked = isLiked(track);
        const offline = !!downloads[track.id];
        return (
          <div
            key={`${track.id}-${i}`}
            className={`track-row ${showAlbum ? "with-album" : ""} ${active ? "active" : ""}`}
            onDoubleClick={() => playTracks(tracks, i, label)}
          >
            {showIndex && (
              <span className="col-index">
                <span className="row-num">{i + 1}</span>
                <button
                  className="row-play"
                  onClick={() => (active ? toggle() : playTracks(tracks, i, label))}
                  aria-label={playing ? "Pause" : "Play"}
                >
                  {playing ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
                </button>
              </span>
            )}
            <span className="col-title">
              <span className="row-art">
                {track.artwork ? <img src={track.artwork} alt="" loading="lazy" /> : <span className="row-art-fallback" />}
                {playing && <span className="row-art-bars"><i /><i /><i /></span>}
              </span>
              <span className="row-text">
                <span className="row-title">
                  {track.title}
                  {track.explicit && <span className="explicit">E</span>}
                  {offline && <CloudDownload size={12} className="offline-badge" />}
                </span>
                <span className="row-artist artist-credit">
                  {trackCredits(track).map((artist, ai) => (
                    <span key={artist.name}>
                      {ai > 0 && ", "}
                      <button
                        onClick={() =>
                          navigate({ type: "artist", title: artist.name, query: artist.name, id: artist.id })
                        }
                      >
                        {artist.name}
                      </button>
                    </span>
                  ))}
                </span>
                {track.addedByName && <span className="row-addedby">Added by {track.addedByName}</span>}
              </span>
            </span>
            {showAlbum && <span className="col-album">{track.album}</span>}
            <span className="col-actions">
              <button
                className={`icon-btn ${offline ? "on" : ""}`}
                onClick={() => void (offline ? removeDownload(track.id) : downloadTrack(track))}
                aria-label={offline ? `Remove download of ${track.title}` : `Download ${track.title}`}
                title={offline ? "Downloaded — tap to remove" : "Download for offline play"}
              >
                {offline ? <CloudDownload size={16} /> : <Download size={16} />}
              </button>
              <button
                className={`icon-btn ${liked ? "liked" : ""}`}
                onClick={() => toggleLike(track)}
                aria-label={liked ? "Unlike" : "Like"}
                title={liked ? "Remove from Liked" : "Add to Liked"}
              >
                <Heart size={16} fill={liked ? "currentColor" : "none"} />
              </button>
              <div className="menu-anchor">
                <button
                  className="icon-btn"
                  onClick={() => {
                    setMenu(menu === track.id ? null : track.id);
                    setSubmenu(false);
                  }}
                  aria-label="More options"
                  title="More"
                >
                  <MoreHorizontal size={17} />
                </button>
                {menu === track.id && (
                  <>
                    <div className="menu-backdrop" onClick={() => setMenu(null)} />
                    <div className="popover">
                      <button onClick={() => { playNext(track); setMenu(null); }}>
                        <ListPlus size={15} /> Play next
                      </button>
                      <button onClick={() => { addToQueue(track); setMenu(null); }}>
                        <Plus size={15} /> Add to queue
                      </button>
                      <button onClick={() => { void startRadio(track); setMenu(null); }}>
                        <Radio size={15} /> Start radio
                      </button>
                      {room.mode !== "none" && (
                        <button onClick={() => { addToRoomQueue(track); setMenu(null); }}>
                          <Plus size={15} /> Add to room queue
                        </button>
                      )}
                      {offline ? (
                        <button onClick={() => { void removeDownload(track.id); setMenu(null); }}>
                          <Trash2 size={15} /> Remove download
                        </button>
                      ) : (
                        <button onClick={() => { void downloadTrack(track); setMenu(null); }}>
                          <Download size={15} /> Save offline
                        </button>
                      )}
                      <div className="popover-sep" />
                      <button onClick={() => setSubmenu((s) => !s)}>
                        <ListPlus size={15} /> Add to playlist
                      </button>
                      {submenu && (
                        <div className="popover-sub">
                          {playlists.length === 0 && <span className="popover-empty">No playlists yet</span>}
                          {playlists.map((pl) => (
                            <button
                              key={pl.id}
                              onClick={() => {
                                addTrackToPlaylist(pl.id, track);
                                setMenu(null);
                              }}
                            >
                              <Check size={13} className="ghost-check" /> {pl.name}
                            </button>
                          ))}
                          <button
                            onClick={() => {
                              const pl = createPlaylist(`Mix ${playlists.length + 1}`, [track]);
                              setMenu(null);
                              void pl;
                            }}
                          >
                            <Plus size={13} /> New playlist with this track
                          </button>
                        </div>
                      )}
                      {onRemove && (
                        <>
                          <div className="popover-sep" />
                          <button onClick={() => { onRemove(track); setMenu(null); }}>
                            <Trash2 size={15} /> Remove from list
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </span>
            <span className="col-time">{formatTime(track.duration)}</span>
          </div>
        );
      })}
    </div>
  );
}
