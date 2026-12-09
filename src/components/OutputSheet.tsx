import { useEffect, useState } from "react";
import { Cast, Check, ChevronRight, SlidersHorizontal, Volume2, X } from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { engine } from "../audio/engine";
import {
  castBlockReason,
  castTrack,
  currentCastState,
  endCastSession,
  loadCastSdk,
  requestCastSession,
  type CastState,
} from "../lib/cast";
import { formatTime } from "../lib/utils";

const DASH = "—";

export function OutputSheet({ onClose, onOpenPipeline }: { onClose: () => void; onOpenPipeline: () => void }) {
  const { currentTrack, settings, updateSettings, toast, seek, toggle } = useApp();
  const snap = usePlayback();
  const [cast, setCast] = useState<CastState>({ supported: false, connected: false, deviceName: null, playerState: null, time: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadCastSdk().then(() => {
      if (!cancelled) setCast(currentCastState());
    });
    const timer = window.setInterval(() => {
      if (!cancelled) setCast(currentCastState());
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const diag = engine.diagnostics();
  const blockReason = castBlockReason(currentTrack);
  const volume = settings.muted ? 0 : settings.volume;

  const connect = async () => {
    if (!currentTrack) return;
    if (blockReason) {
      setError(blockReason);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const opened = await requestCastSession();
      if (!opened) {
        setError(cast.supported ? "No Cast device answered. Check that a speaker is on this Wi-Fi." : "Cast is not available in this app window. Open ChaosBit in Chrome on the same Wi-Fi.");
        return;
      }
      await castTrack(currentTrack, snap.time, snap.playing);
      if (snap.playing) toggle();
      setCast(currentCastState());
      toast(`Casting to ${currentCastState().deviceName ?? "Cast device"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cast failed");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const position = await endCastSession();
      setCast(currentCastState());
      seek(position);
      toast(`Back on this device at ${formatTime(position)}`);
    } finally {
      setBusy(false);
    }
  };

  const stopOnPhone = async () => {
    setBusy(true);
    try {
      const position = await endCastSession();
      setCast(currentCastState());
      if (position > 0) seek(position);
      updateSettings({});
      toast("Playing on this device");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="np-sheet" onClick={onClose}>
      <div className="np-sheet-card" onClick={(e) => e.stopPropagation()}>
        <div className="np-sheet-handle" />
        <div className="np-sheet-head">
          <h3>Audio output</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close audio output"><X size={18} /></button>
        </div>

        <div className="np-output-list">
          <button
            className={`np-output-card ${!cast.connected ? "selected" : ""}`}
            onClick={() => (cast.connected ? void stopOnPhone() : undefined)}
            disabled={busy}
          >
            <div className="icon-tile pink"><Volume2 size={18} /></div>
            <div className="np-output-text">
              <strong>This phone</strong>
              <span>{cast.connected ? "Switch playback back here" : `Playing here · ${diag.format}`}</span>
            </div>
            {!cast.connected && <span className="np-check"><Check size={16} /></span>}
            {cast.connected && <ChevronRight size={16} />}
          </button>

          {cast.connected ? (
            <button className="np-output-card selected" onClick={() => void disconnect()} disabled={busy}>
              <div className="icon-tile violet"><Cast size={18} /></div>
              <div className="np-output-text">
                <strong>{cast.deviceName ?? "Cast device"}</strong>
                <span>Casting · {cast.playerState?.toLowerCase() ?? "connected"}</span>
              </div>
              <span className="np-check"><Check size={16} /></span>
            </button>
          ) : (
            <button
              className={`np-output-card ${blockReason ? "unavailable" : ""}`}
              onClick={() => void connect()}
              disabled={busy || Boolean(blockReason)}
            >
              <div className="icon-tile violet"><Cast size={18} /></div>
              <div className="np-output-text">
                <strong>Chromecast / Google Cast</strong>
                <span>
                  {busy
                    ? "Looking for devices…"
                    : blockReason
                      ? blockReason
                      : cast.supported
                        ? "Find speakers on this Wi-Fi"
                        : "Needs Chrome on the same Wi-Fi"}
                </span>
              </div>
              <ChevronRight size={16} />
            </button>
          )}

          <div className="np-output-card np-volume-card">
            <Volume2 size={16} />
            <input
              className="range"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => updateSettings({ volume: parseFloat(e.target.value), muted: false })}
              aria-label="Volume"
              style={{ background: `linear-gradient(to right, #FF4D6D ${volume * 100}%, rgba(255,255,255,0.18) ${volume * 100}%)` }}
            />
          </div>

          <button className="np-output-card" onClick={onOpenPipeline}>
            <div className="icon-tile violet"><SlidersHorizontal size={18} /></div>
            <div className="np-output-text">
              <strong>Audio Pipeline</strong>
              <span>
                {cast.connected && cast.deviceName ? cast.deviceName : "This device"} · {diag.format} · {diag.graphSampleRate ? `${(diag.graphSampleRate / 1000).toFixed(1)} kHz` : DASH}
              </span>
            </div>
            <ChevronRight size={16} />
          </button>
        </div>

        {error && <p className="np-output-error">{error}</p>}
        {!cast.supported && !error && (
          <p className="np-output-hint">The Cast sender library is not available in this app window, so no device list can be shown.</p>
        )}
      </div>
    </div>
  );
}
