import { useState } from "react";
import { useApp } from "../state/store";
import { Users, Copy, LogOut, RefreshCw } from "lucide-react";

export function RoomView() {
  const {
    room, createRoom, joinRoom, leaveRoom, resyncRoom,
    network, currentTrack, toast,
  } = useApp();
  const [codeInput, setCodeInput] = useState("");

  if (!network.online) {
    return (
      <div className="room-view">
        <h1>Room Dao</h1>
        <p>Rooms need the internet.</p>
      </div>
    );
  }

  if (room.mode === "none") {
    return (
      <div className="room-view">
        <h1>Room Dao</h1>
        <p>Listen together. One host, friends follow.</p>
        <button className="pill-btn" onClick={createRoom}>Create room</button>
        <div className="room-join">
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="6-letter code"
            maxLength={6}
          />
          <button className="pill-btn" onClick={() => joinRoom(codeInput)}>Join</button>
        </div>
      </div>
    );
  }

  const isHost = room.mode === "hosting";
  return (
    <div className="room-view">
      <h1>{isHost ? "You're hosting" : `Listening with ${room.hostName}`}</h1>
      <div className="room-code">
        <strong>{room.code}</strong>
        <button className="icon-btn" onClick={() => { navigator.clipboard?.writeText(room.code); toast("Code copied"); }} aria-label="Copy code">
          <Copy size={16} />
        </button>
      </div>
      <div className="room-track">
        {currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : "No track playing"}
      </div>
      <div className="room-members">
        <h2>Members ({room.members.length})</h2>
        {room.members.map((m) => (
          <div key={m.userId} className="room-member">
            <Users size={14} />
            <span>{m.name}</span>
            <em>{m.userId}</em>
            {m.host ? <span className="badge">Host</span> : null}
          </div>
        ))}
      </div>
      {room.outOfSync ? <p className="room-oos">Out of sync — tap Resync to rejoin the host</p> : null}
      <div className="room-actions">
        {!isHost ? <button className="pill-btn" onClick={resyncRoom}><RefreshCw size={14} /> Resync</button> : null}
        <button className="pill-btn danger" onClick={leaveRoom}><LogOut size={14} /> Leave</button>
      </div>
    </div>
  );
}