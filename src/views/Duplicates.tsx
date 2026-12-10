import { useMemo, useState } from "react";
import { ArrowLeft, Wand2 } from "lucide-react";
import { useApp } from "../state/store";
import { trackFingerprint } from "../lib/mix";
import { searchTracks } from "../lib/api";
import type { Track } from "../types";

interface Copy {
  track: Track;
  location: string;
  playlistId?: string;
}

interface Group {
  fingerprint: string;
  copies: Copy[];
}

export function DuplicatesView() {
  const {
    liked, playlists, downloads, localTracks, playCounts,
    removeLikedTrack, removeTrackFromPlaylist, removeDownload, removeLocalTrack,
    updateTrackMetadata, navigate, toast,
  } = useApp();

  const [deleteDownloads, setDeleteDownloads] = useState(false);
  const [preview, setPreview] = useState<{ title: string; lines: string[]; action: () => void } | null>(null);
  const [fixPreview, setFixPreview] = useState<{ trackId: string; title: string; changes: string[] }[] | null>(null);
  const [patches, setPatches] = useState<Record<string, Partial<Track>>>({});
  const [fixing, setFixing] = useState(false);

  const groups = useMemo<Group[]>(() => {
    const copies: Copy[] = [];
    for (const t of liked) copies.push({ track: t, location: "Liked" });
    for (const pl of playlists) {
      for (const t of pl.tracks) copies.push({ track: t, location: `Playlist: ${pl.name}`, playlistId: pl.id });
    }
    for (const id of Object.keys(downloads)) {
      const e = downloads[id];
      if (e?.track) copies.push({ track: e.track, location: "Downloads" });
    }
    for (const t of localTracks) copies.push({ track: t, location: "Local files" });

    const map = new Map<string, Copy[]>();
    for (const c of copies) {
      const fp = trackFingerprint(c.track);
      if (!map.has(fp)) map.set(fp, []);
      map.get(fp)!.push(c);
    }
    const out: Group[] = [];
    for (const [fp, list] of map.entries()) {
      if (list.length >= 2) out.push({ fingerprint: fp, copies: list });
    }
    return out;
  }, [liked, playlists, downloads, localTracks]);

  const totalExtra = groups.reduce((s, g) => s + (g.copies.length - 1), 0);

  const scoreCopy = (c: Copy) => {
    let s = 0;
    if (downloads[c.track.id]) s += 1000;
    s += playCounts[c.track.id] ?? 0;
    if (c.track.artist) s += 2;
    if (c.track.album) s += 2;
    if (c.track.artwork) s += 1;
    if (c.track.duration) s += 1;
    return s;
  };

  const removeCopy = (c: Copy) => {
    if (c.location === "Liked") removeLikedTrack(c.track.id);
    else if (c.location === "Downloads") void removeDownload(c.track.id);
    else if (c.location === "Local files") removeLocalTrack(c.track.id);
    else if (c.playlistId) removeTrackFromPlaylist(c.playlistId, c.track.id);
    if (c.location !== "Downloads" && deleteDownloads && downloads[c.track.id]) {
      void removeDownload(c.track.id);
    }
  };

  const keepBestForGroup = (g: Group) => {
    const best = g.copies.reduce((a, b) => (scoreCopy(b) > scoreCopy(a) ? b : a), g.copies[0]);
    const toRemove = g.copies.filter((c) => c !== best);
    setPreview({
      title: `Keep best for “${best.track.title}”`,
      lines: toRemove.map((c) => `Remove from ${c.location}: ${c.track.title} — ${c.track.artist}`),
      action: () => {
        for (const c of toRemove) removeCopy(c);
        setPreview(null);
        toast("Duplicates removed");
      },
    });
  };

  const deleteAll = () => {
    const lines: string[] = [];
    const actions: (() => void)[] = [];
    for (const g of groups) {
      const best = g.copies.reduce((a, b) => (scoreCopy(b) > scoreCopy(a) ? b : a), g.copies[0]);
      const toRemove = g.copies.filter((c) => c !== best);
      for (const c of toRemove) {
        lines.push(`• ${c.track.title} — ${c.location}`);
        actions.push(() => removeCopy(c));
      }
    }
    setPreview({
      title: `Delete all duplicates (${groups.length} groups)`,
      lines,
      action: () => {
        for (const a of actions) a();
        setPreview(null);
        toast("All duplicates removed");
      },
    });
  };

  const runFix = async () => {
    setPatches({});
    setFixing(true);
    const seen = new Set<string>();
    const candidates: Track[] = [];
    const allTracks: Track[] = [...liked, ...localTracks];
    for (const pl of playlists) allTracks.push(...pl.tracks);
    for (const t of allTracks) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      if (!t.artist || !t.album) candidates.push(t);
    }
    const results: { trackId: string; title: string; changes: string[] }[] = [];
    for (const t of candidates) {
      let match: Track | null = null;
      try {
        const res = await searchTracks(t.title || t.artist || "", 10);
        match = res.find((c) => {
          const sameTitle = c.title.toLowerCase() === (t.title || "").toLowerCase();
          const sameArtist = !!t.artist && c.artist.toLowerCase() === t.artist.toLowerCase();
          const durationClose = !!t.duration && !!c.duration && Math.abs(c.duration - t.duration) <= 5;
          return sameTitle && (sameArtist || durationClose);
        }) ?? null;
      } catch {
        match = null;
      }
      const changes: string[] = [];
      if (match) {
        const patch: Partial<Track> = {};
        if (!t.artist && match.artist) { patch.artist = match.artist; changes.push(`Artist → ${match.artist}`); }
        if (!t.album && match.album) { patch.album = match.album; changes.push(`Album → ${match.album}`); }
        if (changes.length) {
          results.push({ trackId: t.id, title: t.title, changes });
          setPatches((p) => ({ ...p, [t.id]: patch }));
        } else {
          results.push({ trackId: t.id, title: t.title, changes: ["Could not match confidently"] });
        }
      } else {
        results.push({ trackId: t.id, title: t.title, changes: ["Could not match confidently"] });
      }
    }
    setFixPreview(results);
    setFixing(false);
  };

  return (
    <div className="view">
      <button className="pill-btn" onClick={() => navigate({ type: "settings" })}>
        <ArrowLeft size={14} /> Back
      </button>
      <h1>Duplicates & cleanup</h1>

      {groups.length === 0 ? (
        <div className="empty-state">No duplicates found</div>
      ) : (
        <>
          <p>{groups.length} duplicate groups, {totalExtra} extra copies</p>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button className="pill-btn danger" onClick={deleteAll}>Delete all duplicates</button>
          </div>
          {groups.map((g, i) => {
            const best = g.copies.reduce((a, b) => (scoreCopy(b) > scoreCopy(a) ? b : a), g.copies[0]);
            return (
              <div key={i} style={{ border: "1px solid var(--track)", borderRadius: 8, padding: 10, marginBottom: 10 }}>
                <strong>{best.track.title}</strong> <em>· {best.track.artist}</em>
                <ul style={{ listStyle: "none", padding: 0, margin: "6px 0" }}>
                  {g.copies.map((c, j) => (
                    <li key={j} style={{ fontSize: 13, padding: "2px 0" }}>
                      {c.location} · plays {playCounts[c.track.id] ?? 0} · {downloads[c.track.id] ? "downloaded" : "streamed"}
                      {c === best ? " (kept)" : ""}
                    </li>
                  ))}
                </ul>
                <button className="pill-btn" onClick={() => keepBestForGroup(g)}>Keep best</button>
              </div>
            );
          })}
        </>
      )}

      <section style={{ marginTop: 24 }}>
        <h2>Fix missing info</h2>
        <button className="pill-btn" disabled={fixing} onClick={() => void runFix()}>
          <Wand2 size={14} /> {fixing ? "Checking…" : "Fix missing info"}
        </button>
        {fixPreview && (
          <div style={{ marginTop: 10 }}>
            <ul style={{ listStyle: "none", padding: 0 }}>
              {fixPreview.map((r) => (
                <li key={r.trackId} style={{ padding: "4px 0", borderBottom: "1px solid var(--track)" }}>
                  <strong>{r.title}</strong>: {r.changes.join("; ")}
                </li>
              ))}
            </ul>
            <button className="pill-btn accent" onClick={() => {
              for (const r of fixPreview) {
                const patch = patches[r.trackId];
                if (patch) updateTrackMetadata(r.trackId, patch);
              }
              setFixPreview(null);
              setPatches({});
              toast("Metadata updated");
            }}>Apply fixes</button>
          </div>
        )}
      </section>

      {preview && (
        <div className="modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "var(--bg, #fff)", padding: 16, borderRadius: 8, maxWidth: 420, width: "90%" }}>
            <h3>{preview.title}</h3>
            <div style={{ maxHeight: 240, overflow: "auto", fontSize: 13 }}>
              {preview.lines.length ? preview.lines.map((l, i) => <div key={i}>{l}</div>) : <div>Nothing to remove</div>}
            </div>
            <label style={{ display: "block", marginTop: 8 }}>
              <input type="checkbox" checked={deleteDownloads} onChange={(e) => setDeleteDownloads(e.target.checked)} /> also delete the download
            </label>
            <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
              <button className="pill-btn" onClick={() => setPreview(null)}>Cancel</button>
              <button className="pill-btn danger" onClick={preview.action}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
