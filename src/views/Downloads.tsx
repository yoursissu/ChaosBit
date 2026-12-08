import { CloudDownload, Play, Trash2 } from "lucide-react";
import { useApp } from "../state/store";
import { TrackList } from "../components/TrackList";
import { formatLongTime } from "../lib/utils";

export function DownloadsView() {
  const { downloads, playTracks, removeDownload, toast } = useApp();
  const tracks = Object.values(downloads).map((d) => d.track);

  return (
    <div className="view view-local">
      <header className="view-head">
        <h1>Offline</h1>
        <p>
          Saved to this browser with IndexedDB so they keep playing without a network hop. {tracks.length} track
          {tracks.length === 1 ? "" : "s"}
          {tracks.length ? ` · ${formatLongTime(tracks.reduce((s, t) => s + t.duration, 0))}` : ""}
        </p>
      </header>

      <div className="offline-banner">
        <CloudDownload size={18} />
        <span>
          Downloads are stored locally and play from disk. Removing one frees its space immediately.
        </span>
        <button
          className="pill-btn"
          onClick={() => {
            if (!tracks.length) {
              toast("Nothing saved offline yet");
              return;
            }
            playTracks(tracks, 0, "Offline");
          }}
        >
          <Play size={14} fill="currentColor" /> Play all
        </button>
      </div>

      <TrackList
        tracks={tracks}
        label="Offline"
        onRemove={(t) => void removeDownload(t.id)}
        emptyMessage="Nothing saved offline. Open a track's “More” menu and choose Save offline."
      />

      {tracks.length > 0 && (
        <button
          className="pill-btn danger"
          onClick={() => tracks.forEach((t) => void removeDownload(t.id))}
        >
          <Trash2 size={14} /> Remove all downloads
        </button>
      )}
    </div>
  );
}
