import { useEffect, useRef, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { useApp } from "../state/store";
import {
  getCustomPipedInstance,
  healthCheckInstance,
  retryAfterServerChange,
  setCustomPipedInstance,
} from "../lib/streams";

let pendingScroll = false;
const scrollListeners = new Set<() => void>();

/** Ask the My Piped server field to scroll into view and focus. */
export function requestMyServerScroll(): void {
  pendingScroll = true;
  for (const listener of scrollListeners) listener();
}

/**
 * Test-and-save field for the user's own Piped server. It uses the same
 * localStorage slot as the stream resolver, so a saved server is tried first.
 * Shown in Settings for every account, and inside Stream Health.
 */
export function MyServerField({ onChange }: { onChange?: () => void }) {
  const { toast, playback, retryPlayback } = useApp();
  const rootRef = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState(() => getCustomPipedInstance());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = getCustomPipedInstance();

  useEffect(() => {
    const run = () => {
      if (!pendingScroll) return;
      pendingScroll = false;
      const root = rootRef.current;
      if (!root) return;
      root.scrollIntoView({ behavior: "smooth", block: "center" });
      root.querySelector("input")?.focus({ preventScroll: true });
    };
    scrollListeners.add(run);
    if (pendingScroll) requestAnimationFrame(run);
    return () => {
      scrollListeners.delete(run);
    };
  }, []);

  const testAndSave = async () => {
    const value = url.trim();
    if (!value) {
      setResult({ ok: false, text: "Enter a server URL first." });
      return;
    }
    if (!setCustomPipedInstance(value)) {
      setResult({ ok: false, text: "Use a full URL that starts with http:// or https://" });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const health = await healthCheckInstance(value.replace(/\/+$/, ""));
      onChange?.();
      retryAfterServerChange(playback, retryPlayback);
      const search = health.search;
      const streams = health.streams;
      if (search?.ok && streams?.ok) {
        setResult({
          ok: true,
          text: `Search OK · Streams OK (${health.ms ?? 0} ms). This server is tried first now.`,
        });
        toast("My server saved");
      } else if (search?.ok) {
        setResult({
          ok: false,
          text: `Search works, but streams failed: ${streams?.error || "no audio"}. Public servers will be used instead.`,
        });
      } else {
        setResult({
          ok: false,
          text: `Server failed: ${search?.error || streams?.error || "no answer"}. Public servers will be used instead.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setCustomPipedInstance("");
    setUrl("");
    setResult(null);
    onChange?.();
    retryAfterServerChange(playback, retryPlayback);
    toast("My server removed");
  };

  return (
    <div className="set-server" ref={rootRef} id="my-piped-server">
      <input
        className="set-input"
        type="url"
        inputMode="url"
        placeholder="https://pipedapi.example.com"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-label="My Piped server URL"
      />
      <div className="set-server-actions">
        <button className="pill-btn accent" type="button" disabled={busy} onClick={() => void testAndSave()}>
          <Check size={14} /> {busy ? "Testing…" : "Test and save"}
        </button>
        {saved && (
          <button className="pill-btn" type="button" onClick={clear}>
            <Trash2 size={14} /> Clear
          </button>
        )}
      </div>
      {result && <p className={`set-server-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
    </div>
  );
}
