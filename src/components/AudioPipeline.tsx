import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, AudioLines, Cpu, FileAudio, Speaker, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { useApp, usePlayback } from "../state/store";
import { engine } from "../audio/engine";
import { formatTime } from "../lib/utils";

const DASH = "—";

const khz = (rate: number | null | undefined) => (rate ? `${(rate / 1000).toFixed(1)} kHz` : DASH);

const dbfs = (value: number | null) => {
  if (value === null) return DASH;
  if (!Number.isFinite(value) || value <= -70) return "silent";
  return `${value.toFixed(1)} dBFS`;
};

/** Where the audio actually comes from, derived from the element's current URL. */
function sourceKind(src: string, format: string, local?: boolean): string {
  if (!src) return DASH;
  if (src.startsWith("blob:") || src.startsWith("data:")) return "Local file";
  try {
    const host = new URL(src).host.replace(/^www\./, "");
    if (/itunes|mzstatic|apple/i.test(host)) return "iTunes catalog (Apple)";
    if (/youtube|googlevideo/i.test(host)) return "YouTube Music (fallback)";
    if (/flac/i.test(src) || format === "FLAC") return "Lossless Module / FLAC";
    if (/alac|m4a/i.test(src) && /lossless/i.test(src)) return "Lossless Module / ALAC";
    return host;
  } catch {
    return local ? "Local file" : DASH;
  }
}

const decoderFor = (format: string): string => {
  if (format.startsWith("AAC")) return "System AAC decoder";
  if (format === "MP3") return "System MP3 decoder";
  if (format === "FLAC") return "System FLAC decoder";
  if (format === "WAV") return "PCM (WAV) reader";
  return "System media decoder";
};

const READINESS = ["nothing", "metadata", "current data", "future data", "enough data"];

interface Row {
  label: string;
  value: string;
}

function Section({ icon: Icon, title, rows }: { icon: LucideIcon; title: string; rows: Row[] }) {
  return (
    <section className="pipeline-section">
      <div className="pipeline-rail">
        <span className="pipeline-icon">
          <Icon size={15} />
        </span>
      </div>
      <div>
        <span className="pipeline-label">{title}</span>
        <dl className="pipeline-rows">
          {rows.map((row) => (
            <div className="pipeline-row" key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Compact one-line status used as the Settings row subtitle. */
export function PipelineSummary() {
  const snap = usePlayback();
  const diag = engine.diagnostics();
  return (
    <em>
      {diag.format} → Float32 · {khz(snap.sampleRate)}
    </em>
  );
}

export function AudioPipeline({ onClose }: { onClose: () => void }) {
  const { currentTrack, settings } = useApp();
  const snap = usePlayback();
  const diag = engine.diagnostics();
  const [bitExact, setBitExact] = useState(engine.getBitExact());
  const [stereoWidth, setStereoWidth] = useState(engine.getStereoWidth());
  const [sinks, setSinks] = useState<MediaDeviceInfo[]>([]);
  const [sinkId, setSinkId] = useState(engine.getOutputSinkId());

  useEffect(() => {
    void engine.listOutputDevices().then(setSinks);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const duration = snap.duration || currentTrack?.duration || 0;
  const volume = settings.muted ? 0 : settings.volume;
  const gainDb = settings.muted ? "Muted" : diag.mastered ? `${(20 * Math.log10(diag.mastered)).toFixed(1)} dB` : DASH;
  const eqState = settings.eqEnabled ? `${settings.eqPreset} · active` : `${settings.eqPreset} · bypassed`;
  const resampler = settings.speed === 1 ? "Browser default" : "Pitch-preserving (playbackRate)";

  // Rendered into <body>: the app shell is its own stacking context, so an
  // overlay living inside a view would sit under the player bar.
  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="pipeline-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Audio pipeline">
        <header className="pipeline-head">
          <button className="icon-btn pipeline-close" onClick={onClose} aria-label="Close audio pipeline">
            <X size={18} />
          </button>
          <h3>Audio Pipeline</h3>
          <p>Live signal path, decoder to output</p>
          <span className={`badge ${snap.playing ? "" : "ghost"} pipeline-live`}>
            <Activity size={12} /> {snap.playing ? "Live" : "Idle"}
          </span>
        </header>

        <div className="pipeline-body">
          <svg className="pipeline-svg" viewBox="0 0 400 60" aria-hidden="true">
            <defs>
              <linearGradient id="pg" x1="0" x2="1">
                <stop offset="0%" stopColor="#00e5ff" />
                <stop offset="50%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#ffffff" />
              </linearGradient>
            </defs>
            <line x1="20" y1="30" x2="380" y2="30" stroke="url(#pg)" strokeWidth="3" strokeDasharray="8 6">
              <animate attributeName="stroke-dashoffset" from="0" to="-28" dur="1.2s" repeatCount="indefinite" />
            </line>
            {['Source','Decoder','DSP','Output'].map((label, i) => (
              <g key={label} transform={`translate(${40 + i * 110},30)`}>
                <circle r="10" fill="#0a0e1e" stroke="url(#pg)" strokeWidth="2" />
                <text y="28" textAnchor="middle" fontSize="9" fill="#e6e9f2">{label}</text>
              </g>
            ))}
          </svg>
          <Section
            icon={FileAudio}
            title="Track info"
            rows={[
              { label: "Source", value: sourceKind(diag.source, diag.format, currentTrack?.local) },
              { label: "Format", value: diag.format },
              { label: "Bit depth", value: DASH },
              { label: "Bitrate", value: DASH },
              { label: "Bitrate", value: DASH },
              { label: "Channels", value: diag.channels === 1 ? "Mono" : `Stereo (${diag.channels}ch)` },
              { label: "Duration", value: duration ? formatTime(duration) : DASH },
            ]}
          />

          <Section
            icon={Cpu}
            title="Decoder"
            rows={[
              { label: "Decoder", value: decoderFor(diag.format) },
              { label: "Output", value: "Float32 PCM" },
              { label: "Input", value: "HTMLAudioElement · streamed" },
              { label: "Readiness", value: READINESS[diag.readyState] ?? String(diag.readyState) },
              { label: "Buffered", value: `${diag.buffered.toFixed(1)} s` },
              { label: "Rate", value: `${diag.playbackRate.toFixed(2)}×` },
            ]}
          />

          <Section
            icon={AudioLines}
            title="Resampler"
            rows={[
              { label: "I/O rate", value: `${DASH} → ${khz(diag.graphSampleRate)}` },
              { label: "Type", value: resampler },
              { label: "Cutoff", value: DASH },
              { label: "Quality", value: "Browser default" },
            ]}
          />

          <Section
            icon={SlidersHorizontal}
            title="DSP"
            rows={[
              { label: "PCM format", value: "Float32" },
              { label: "Sample rate", value: khz(diag.graphSampleRate) },
              { label: "Gain", value: `${gainDb} · volume ${Math.round(volume * 100)}%` },
              { label: "Measured", value: `${dbfs(diag.rmsDb)} RMS · ${dbfs(diag.peakDb)} peak` },
              { label: "EQ preset", value: eqState },
              { label: "Buffers", value: `${diag.slots || 2} slots${diag.armed ? " · next armed" : ""}` },
              { label: "Output API", value: "Web Audio · AudioContext.destination" },
              { label: "Bit-exact / bypass DSP", value: diag.bitExact ? "Yes — DSP nodes disconnected" : settings.eqEnabled ? "No — 10-band EQ in path" : "No — Web Audio mixing" },
            ]}
          />

          <Section
            icon={Speaker}
            title="Output device"
            rows={[
              { label: "Device name", value: "System default output" },
              { label: "Route", value: "Default output" },
              { label: "Transport", value: "Web Audio API" },
              { label: "Direct", value: "Not supported (mixed path)" },
              { label: "Context rate", value: khz(diag.graphSampleRate) },
              {
                label: "Latency",
                value: diag.baseLatency === null ? DASH : `${(diag.baseLatency * 1000).toFixed(1)} ms base`,
              },
              { label: "System", value: "OS mixer, managed by the browser" },
              { label: "State", value: diag.state },
            ]}
          />

          <section className="pipeline-section">
            <div className="pipeline-rail"><span className="pipeline-icon"><SlidersHorizontal size={15} /></span></div>
            <div>
              <span className="pipeline-label">DSP &amp; output controls</span>
              <dl className="pipeline-rows">
                <div className="pipeline-row">
                  <dt>Bit-exact / bypass DSP</dt>
                  <dd>
                    <button className={`switch ${bitExact ? "on" : ""}`} onClick={() => { const v = !bitExact; setBitExact(v); engine.setBitExact(v); }} type="button"><span /></button>
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Stereo width (pan)</dt>
                  <dd>
                    <input type="range" min={-1} max={1} step={0.05} value={stereoWidth}
                      onChange={(e) => { const v = parseFloat(e.target.value); setStereoWidth(v); engine.setStereoWidth(v); }} />
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Output sink</dt>
                  <dd>
                    <select value={sinkId} onChange={async (e) => { const v = e.target.value; setSinkId(v); await engine.setOutputSink(v); }}>
                      <option value="">System default</option>
                      {sinks.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>{d.label || "Audio output"}</option>
                      ))}
                    </select>
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Buffer size</dt>
                  <dd>{diag.baseLatency === null ? DASH : `${(diag.baseLatency * 1000).toFixed(1)} ms base`}</dd>
                </div>
              </dl>
              <p style={{ fontSize: 11, color: "var(--fg-muted)", marginTop: 8 }}>
                Bit-exact disconnects EQ, panner and gain DSP nodes (audio still flows through the browser mixer; true bit-exact output is not available in-browser).
                Stereo width uses StereoPannerNode. Output sink uses AudioContext.setSinkId when supported; otherwise falls back to system default.
              </p>
            </div>
          </section>

          <p className="pipeline-note">
            Browsers do not expose the source bit depth, the source bitrate or the hardware device name, so those stay
            blank instead of being guessed. Everything else is read from the live Web Audio graph — gain, levels and
            latency are measured as they run.
          </p>
        </div>

        <footer className="pipeline-foot">
          <button className="pill-btn accent" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
