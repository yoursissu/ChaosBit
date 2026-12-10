import { useEffect, useState } from "react";
import { useApp } from "../state/store";
import {
  Users,
  Copy,
  Check,
  LogOut,
  RefreshCw,
  Crown,
  Radio,
  Music2,
  Hash,
  Link2,
  AlertTriangle,
  WifiOff,
  ThumbsUp,
} from "lucide-react";

/** Seconds as m:ss. */
function clock(seconds?: number): string {
  const total = Math.max(0, Math.floor(seconds ?? 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function RoomView() {
  const {
    room,
    createRoom,
    joinRoom,
    leaveRoom,
    resyncRoom,
    voteRoomTrack,
    userId,
    network,
    currentTrack,
    toast,
  } = useApp();
  const [codeInput, setCodeInput] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copyCode = () => {
    navigator.clipboard?.writeText(room.code);
    setCopied(true);
    toast("Code copied");
  };

  const header = (
    <header className="rd-head">
      <div className="rd-brand">
        <span className="rd-mark" aria-hidden="true">
          <Radio size={17} />
        </span>
        <div className="rd-brand-text">
          <h1>Room Dao</h1>
          <p>Listen together — one host, everyone follows.</p>
        </div>
      </div>
      <span className={`rd-status ${network.online ? "on" : "off"}`}>
        <i className="rd-dot" aria-hidden="true" />
        {network.online ? "Online" : "Offline"}
      </span>
    </header>
  );

  if (!network.online) {
    return (
      <div className="view rd">
        {header}
        <section className="rd-panel rd-empty">
          <WifiOff size={26} />
          <h2>No connection</h2>
          <p>A Room Dao session needs the internet. Connect, then come back.</p>
        </section>
      </div>
    );
  }

  if (room.mode === "none") {
    return (
      <div className="view rd">
        {header}

        <section className="rd-grid">
          <article className="rd-panel rd-create">
            <span className="rd-label">Session · Host</span>
            <h2>Open a room</h2>
            <p>You keep control of playback. Friends join with a short code.</p>
            <button className="rd-btn primary" onClick={createRoom}>
              <Radio size={16} /> Create room
            </button>
          </article>

          <article className="rd-panel">
            <span className="rd-label">Session · Join</span>
            <h2>Enter a code</h2>
            <p>Type the 6 letters your host gave you.</p>
            <div className="rd-code-field">
              <Hash size={16} aria-hidden="true" />
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
                placeholder="ABC123"
                maxLength={6}
                aria-label="Room code"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button
              className="rd-btn"
              disabled={codeInput.length < 6}
              onClick={() => joinRoom(codeInput)}
            >
              <Link2 size={16} /> Join room
            </button>
          </article>
        </section>

        <section className="rd-readouts" aria-label="Room status">
          <div className="rd-readout">
            <span className="rd-label">Connection</span>
            <strong className="ok">{network.online ? "Online" : "Offline"}</strong>
          </div>
          <div className="rd-readout">
            <span className="rd-label">Room</span>
            <strong>None</strong>
          </div>
          <div className="rd-readout">
            <span className="rd-label">Members</span>
            <strong>0</strong>
          </div>
          <div className="rd-readout">
            <span className="rd-label">Audio</span>
            <strong>{currentTrack ? "Loaded" : "Silent"}</strong>
          </div>
        </section>

        <section className="rd-steps" aria-label="How a room works">
          <div className="rd-step">
            <span className="rd-step-num">01</span>
            <strong>Host opens</strong>
            <em>The room gets a 6-letter code.</em>
          </div>
          <div className="rd-step">
            <span className="rd-step-num">02</span>
            <strong>Friends join</strong>
            <em>Each one types the code.</em>
          </div>
          <div className="rd-step">
            <span className="rd-step-num">03</span>
            <strong>Same song</strong>
            <em>Everyone hears the host's track.</em>
          </div>
        </section>
      </div>
    );
  }

  const isHost = room.mode === "hosting";
  const hostTrack = room.hostPlayback?.track ?? null;
  const track = hostTrack ?? currentTrack ?? null;
  const live = room.hostPlayback?.playing ?? true;
  const position = room.hostPlayback?.positionSeconds;

  return (
    <div className="view rd">
      {header}

      <section className="rd-panel rd-session">
        <div className="rd-session-top">
          <span className={`rd-role ${isHost ? "host" : "guest"}`}>
            {isHost ? <Crown size={13} /> : <Users size={13} />}
            {isHost ? "Host" : "Member"}
          </span>

          <div className="rd-code">
            <span className="rd-code-label">Room code</span>
            <strong>{room.code}</strong>
            <button
              className={`rd-copy ${copied ? "copied" : ""}`}
              onClick={copyCode}
              aria-label={copied ? "Code copied" : "Copy room code"}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>

          <span className="rd-count">
            <Users size={13} /> {room.members.length}
          </span>
        </div>

        <div className="rd-track">
          <span className="rd-art">
            {track?.artwork ? <img src={track.artwork} alt="" /> : <Music2 size={20} />}
          </span>
          <div className="rd-track-text">
            <span className="rd-label">{live ? "Now playing" : "Paused"}</span>
            <strong>{track ? track.title : "No song playing"}</strong>
            <em>{track ? track.artist : "The host has not started a track"}</em>
          </div>
          {typeof position === "number" && (
            <span className="rd-time">{clock(position)}</span>
          )}
        </div>

        {room.queue?.length > 0 && (
          <div className="rd-queue" style={{ marginTop: 12 }}>
            <h3 style={{ fontSize: 13, margin: "8px 0 4px" }}>Room queue</h3>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {room.queue.map((t) => {
                const votes = room.votes?.[t.id] ?? [];
                const voted = votes.includes(userId);
                return (
                  <li key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}>
                    <span style={{ flex: 1, fontSize: 13 }}>
                      {t.title} <em style={{ opacity: 0.7 }}>· {t.artist}</em>
                    </span>
                    <button
                      className={`icon-btn ${voted ? "liked" : ""}`}
                      onClick={() => voteRoomTrack(t.id)}
                      aria-label="Vote"
                      title="Vote"
                    >
                      <ThumbsUp size={14} />
                    </button>
                    <span style={{ fontSize: 12, minWidth: 16, textAlign: "center" }}>{votes.length}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {room.outOfSync && (
          <div className="rd-alert" role="status">
            <AlertTriangle size={15} />
            <span>Out of sync with the host. Tap Resync.</span>
          </div>
        )}
      </section>

      <section className="rd-panel rd-members">
        <header className="rd-members-head">
          <h2>Members</h2>
          <span className="rd-count">{room.members.length} in room</span>
        </header>
        {room.members.length ? (
          <ul className="rd-member-list">
            {room.members.map((m, i) => (
              <li
                key={m.userId}
                className={`rd-member ${m.host ? "is-host" : ""}`}
                style={{ animationDelay: `${Math.min(i, 12) * 55}ms` }}
              >
                <span className="rd-avatar" aria-hidden="true">{initials(m.name)}</span>
                <span className="rd-member-text">
                  <strong>{m.name}</strong>
                  <em>{m.userId}</em>
                </span>
                {m.host && <span className="rd-tag">Host</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rd-hint">No one has joined yet. Share the code.</p>
        )}
      </section>

      <div className="rd-actions">
        {!isHost && (
          <button className="rd-btn" onClick={resyncRoom}>
            <RefreshCw size={15} /> Resync
          </button>
        )}
        <button className="rd-btn danger" onClick={leaveRoom}>
          <LogOut size={15} /> Leave room
        </button>
      </div>
    </div>
  );
}
