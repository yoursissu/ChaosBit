import { useEffect, useState } from "react";
import { loadTopArtists, type TopArtist } from "../lib/api";
import { useApp } from "../state/store";
import { Section, Shelf } from "./Cards";

/** 2500000 → "2.5M subscribers". Only used when the catalog sends a count. */
function subscriberLabel(count: number): string {
  const scaled =
    count >= 1_000_000
      ? `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
      : count >= 1_000
        ? `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}K`
        : String(count);
  return `${scaled} ${count === 1 ? "subscriber" : "subscribers"}`;
}

function ArtistCard({ artist }: { artist: TopArtist }) {
  const { navigate } = useApp();
  return (
    <button
      className="artist-card"
      onClick={() => navigate({ type: "artist", id: artist.id, title: artist.name, query: artist.name })}
      aria-label={`Open ${artist.name}`}
    >
      <span className="artist-avatar">
        {artist.artwork ? (
          <img src={artist.artwork} alt="" loading="lazy" />
        ) : (
          <span className="artist-letter">{artist.name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <span className="artist-name">{artist.name}</span>
      {typeof artist.subscribers === "number" && (
        <span className="artist-subs">{subscriberLabel(artist.subscribers)}</span>
      )}
    </button>
  );
}

export function TopArtists({ limit = 10, country }: { limit?: number; country?: string | null }) {
  const [artists, setArtists] = useState<TopArtist[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadTopArtists(limit, country ?? undefined)
      .then((list) => {
        if (cancelled) return;
        setArtists(list);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [limit, country]);

  // Nothing to show: hide the whole section, without an error message.
  if (!loading && artists.length === 0) return null;

  return (
    <Section title="Top artists">
      <Shelf>
        {loading
          ? Array.from({ length: 8 }).map((_, i) => (
              <div className="artist-card is-loading" key={`sk-${i}`} aria-hidden="true">
                <span className="artist-avatar skeleton" />
                <span className="skeleton skeleton-line" />
              </div>
            ))
          : artists.map((artist) => <ArtistCard key={artist.id} artist={artist} />)}
      </Shelf>
    </Section>
  );
}
