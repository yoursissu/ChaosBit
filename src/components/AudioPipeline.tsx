import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AudioLines, Cpu, FileAudio, Speaker, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { Device } from "@capacitor/device";
import { useApp, usePlayback } from "../state/store";
import { engine } from "../audio/engine";
import { getLastPlaybackDiagnostic } from "../lib/streams";

const DASH = "—";

const khz = (rate: number | null | undefined) => (rate ? `${(rate / 1000).toFixed(1)} kHz` : DASH);

/** Piped reports bits per second; some instances report kbps. Show one honest unit. */
const kbps = (value: number | null | undefined) => {
  if (!value || value <= 0) return DASH;
  return `${Math.round(value > 10000 ? value / 1000 : value)} kbps`;
};

const dbfs = (value: number | null) => {
  if (value === null) return DASH;
  if (!Number.isFinite(value) || value <= -70) return "silent";
  return `${value.toFixed(1)} dBFS`;
};

/** Where the audio actually comes from, derived from the element's current URL. */
function sourceKind(src: string, local?: boolean): string {
  if (!src) return DASH;
  if (src.startsWith("blob:") || src.startsWith("data:")) return "Local file";
  try {
    const host = new URL(src).host.replace(/^www\./, "");
    if (/youtube|googlevideo/i.test(host)) return "YouTube";
    if (/itunes|mzstatic|apple/i.test(host)) return "iTunes catalog (Apple)";
    return host;
  } catch {
    return local ? "Local file" : DASH;
  }
}

/** Container/codec name only; the stream itself is always AAC here. */
const codecFor = (format: string): string => {
  if (/mp3/i.test(format)) return "MP3";
  if (/flac/i.test(format)) return "FLAC";
  if (/wav/i.test(format)) return "WAV";
  return "AAC";
};

const decoderFor = (format: string): string => {
  if (format.startsWith("AAC")) return "System AAC decoder";
  if (format === "MP3") return "System MP3 decoder";
  if (format === "FLAC") return "System FLAC decoder";
  if (format === "WAV") return "PCM (WAV) reader";
  return "System media decoder";
};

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
  const diag = engine.diagnostics();
  return (
    <em>
      Float32 PCM · {khz(diag.graphSampleRate)}
    </em>
  );
}

export function AudioPipeline({ onClose }: { onClose: () => void }) {
  const { currentTrack, settings } = useApp();
  usePlayback();
  const diag = engine.diagnostics();
  const [bitExact, setBitExact] = useState(engine.getBitExact());
  const [stereoWidth, setStereoWidth] = useState(engine.getStereoWidth());
  const [sinks, setSinks] = useState<MediaDeviceInfo[]>([]);
  const [sinkId, setSinkId] = useState(engine.getOutputSinkId());
  const [deviceModel, setDeviceModel] = useState<string | null>(null);

  useEffect(() => {
    void engine.listOutputDevices().then(setSinks);
  }, []);

  // Real hardware model from the Capacitor Device API. Empty on the web, so it
  // stays a dash instead of a made-up name.
  useEffect(() => {
    let alive = true;
    void Device.getInfo()
      .then((info) => {
        if (!alive) return;
        const model = (info.model || "").trim();
        setDeviceModel(model && !/^(web|unknown)$/i.test(model) ? model : null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The resolver records the stream it actually chose for this track.
  const streamDiag = getLastPlaybackDiagnostic();
  const streamForTrack =
    streamDiag &&
    currentTrack &&
    (streamDiag.trackId === currentTrack.id ||
      (currentTrack.youtubeId && streamDiag.videoId === currentTrack.youtubeId))
      ? streamDiag
      : null;

  const rate = diag.graphSampleRate;
  const volume = settings.muted ? 0 : settings.volume;
  const gainDb = settings.muted ? "Muted" : diag.mastered ? `${(20 * Math.log10(diag.mastered)).toFixed(1)} dB` : DASH;
  const eqState = settings.eqEnabled ? `${settings.eqPreset} · active` : `${settings.eqPreset} · bypassed`;
  const idle = settings.speed === 1;
  const pan = Math.round(stereoWidth * 100);
  const panText = pan === 0 ? "0% centre" : `${Math.abs(pan)}% ${pan > 0 ? "right" : "left"}`;

  return createPortal(
    <div className="modal-overlay pipeline-overlay" onClick={onClose}>
      <div
        className="pipeline-sheet"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Audio pipeline"
      >
        {currentTrack?.artwork && (
          <div
            className="pipeline-blur"
            style={{ backgroundImage: `url("${currentTrack.artwork}")` }}
            aria-hidden="true"
          />
        )}

        <header className="pipeline-head">
          <span className="pipeline-handle" aria-hidden="true" />
          <h3>Audio Pipeline</h3>
          <p>Live signal path, decoder to output</p>
        </header>

        <div className="pipeline-body">
          <Section
            icon={FileAudio}
            title="Track info"
            rows={[
              { label: "Source", value: sourceKind(diag.source, currentTrack?.local) },
              { label: "Format", value: codecFor(diag.format) },
              { label: "Bit Depth", value: DASH },
              { label: "Sample Rate", value: khz(rate) },
              { label: "Bitrate", value: kbps(streamForTrack?.bitrate) },
              { label: "PCM Data Rate", value: DASH },
              { label: "Channels", value: diag.channels === 1 ? "Mono" : "Stereo" },
            ]}
          />

          <Section
            icon={Cpu}
            title="Decoder"
            rows={[
              { label: "Decoder Name", value: decoderFor(diag.format) },
              { label: "Format", value: "Float32 PCM" },
            ]}
          />

          <Section
            icon={AudioLines}
            title="Resampler"
            rows={[
              { label: "I/O Rate", value: `${DASH} → ${khz(rate)}` },
              { label: "Type", value: idle ? "None" : "Pitch-preserving (playbackRate)" },
              { label: "Cutoff", value: DASH },
              { label: "Quality", value: idle ? "Passthrough" : "Browser default" },
            ]}
          />

          <Section
            icon={SlidersHorizontal}
            title="DSP"
            rows={[
              { label: "PCM Format", value: "Float32" },
              { label: "Sample Rate", value: khz(rate) },
              { label: "Gain", value: `${gainDb} · volume ${Math.round(volume * 100)}%` },
              { label: "Measured", value: `${dbfs(diag.rmsDb)} RMS · ${dbfs(diag.peakDb)} peak` },
              { label: "EQ Preset", value: eqState },
              { label: "Stereo Expand", value: panText },
              { label: "Buffers", value: `${diag.slots || 2}x${diag.armed ? " · next armed" : ""}` },
              { label: "Output API", value: "Web Audio API" },
              {
                label: "Bit-exact",
                value: diag.bitExact
                  ? "Yes — DSP nodes disconnected"
                  : settings.eqEnabled
                    ? "No — 10-band EQ in path"
                    : "No — Web Audio mixing",
              },
            ]}
          />

          <Section
            icon={Speaker}
            title="Output device"
            rows={[
              { label: "Device Name", value: deviceModel ?? DASH },
              { label: "Route", value: "Default output" },
              { label: "Transport", value: "Web Audio API" },
              { label: "Direct", value: "Not Supported (Mixed Path)" },
              { label: "Output", value: `Float32 / ${khz(rate)}` },
              { label: "System", value: "OS mixer, managed by the browser" },
              { label: "State", value: diag.state },
            ]}
          />

          <section className="pipeline-section">
            <div className="pipeline-rail">
              <span className="pipeline-icon">
                <SlidersHorizontal size={15} />
              </span>
            </div>
            <div>
              <span className="pipeline-label">DSP &amp; output controls</span>
              <dl className="pipeline-rows">
                <div className="pipeline-row">
                  <dt>Bit-exact / bypass DSP</dt>
                  <dd>
                    <button
                      className={`switch ${bitExact ? "on" : ""}`}
                      onClick={() => {
                        const v = !bitExact;
                        setBitExact(v);
                        engine.setBitExact(v);
                      }}
                      type="button"
                    >
                      <span />
                    </button>
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Stereo width (pan)</dt>
                  <dd>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={stereoWidth}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setStereoWidth(v);
                        engine.setStereoWidth(v);
                      }}
                    />
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Output sink</dt>
                  <dd>
                    <select
                      value={sinkId}
                      onChange={async (e) => {
                        const v = e.target.value;
                        setSinkId(v);
                        await engine.setOutputSink(v);
                      }}
                    >
                      <option value="">System default</option>
                      {sinks.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || "Audio output"}
                        </option>
                      ))}
                    </select>
                  </dd>
                </div>
                <div className="pipeline-row">
                  <dt>Buffer size</dt>
                  <dd>{diag.baseLatency === null ? DASH : `${(diag.baseLatency * 1000).toFixed(1)} ms base`}</dd>
                </div>
              </dl>
            </div>
          </section>

          <p className="pipeline-note">
            Browsers do not expose the source bit depth or the hardware device name, so those show a dash. Output
            runs through the Web Audio mixer, which the page cannot bypass.
          </p>
        </div>

        <footer className="pipeline-foot">
          <button className="pipeline-done" onClick={onClose} type="button">
            Done
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
