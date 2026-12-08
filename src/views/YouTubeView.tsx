import { useState } from "react";
import { Play, Search as SearchIcon, Loader, X, KeyRound } from "lucide-react";
import { youTubeConfigured, setYouTubeApiKey, searchYouTube, type YTVideo } from "../lib/youtube";
import { YouTubeHost } from "../components/YouTubeHost";
import { useApp } from "../state/store";

export function YouTubeView() {
  const { toast } = useApp();
  const [keyInput, setKeyInput] = useState("");
  const [configured, setConfigured] = useState(youTubeConfigured());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<YTVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);

  const saveKey = () => {
    setYouTubeApiKey(keyInput);
    setConfigured(youTubeConfigured());
    toast("YouTube API key saved");
  };

  const search = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const r = await searchYouTube(query.trim(), 20);
      setResults(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  };

  if (!configured) {
    return (
      <div className="view">
        <header className="view-head">
          <h1>YouTube Music</h1>
          <p>Play full songs via YouTube's official embedded player.</p>
        </header>
        <section className="settings-card">
          <h2><KeyRound size={16} /> Setup</h2>
          <p className="settings-note">
            Create a YouTube Data API v3 key in Google Cloud Console, then paste it here (or set VITE_YOUTUBE_API_KEY and rebuild). Playback uses YouTube's official IFrame player.
          </p>
          <div className="setting-row">
            <input value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="YouTube Data API key" style={{ flex: 1 }} />
            <button className="pill-btn accent" onClick={saveKey} disabled={!keyInput.trim()}>Save</button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="view">
      <header className="view-head">
        <h1>YouTube Music</h1>
        <p>Search and play full songs.</p>
      </header>
      <div className="yt-search">
        <SearchIcon size={16} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder="Search YouTube Music" />
        <button className="pill-btn accent" onClick={() => void search()} disabled={loading}>
          {loading ? <Loader size={14} className="spin" /> : "Search"}
        </button>
        {query && <button className="icon-btn" onClick={() => setQuery("")} aria-label="Clear"><X size={16} /></button>}
      </div>
      {error && <div className="yt-error">{error}</div>}
      {currentId && (
        <section className="settings-card" style={{ marginTop: 12 }}>
          <YouTubeHost videoId={currentId} />
        </section>
      )}
      <section className="settings-card" style={{ marginTop: 12 }}>
        <h2>Results</h2>
        {results.length === 0 && <p className="settings-note">Search to find full songs.</p>}
        {results.map((v) => (
          <div key={v.id} className="setting-row">
            {v.thumbnail && <img src={v.thumbnail} alt="" style={{ width: 56, height: 42, objectFit: "cover", borderRadius: 6 }} />}
            <span className="setting-text">
              <strong>{v.title}</strong>
              <em>{v.channel}</em>
            </span>
            <button className="pill-btn accent" onClick={() => setCurrentId(v.id)}>
              <Play size={13} /> Play
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}