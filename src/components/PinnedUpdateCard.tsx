import { useState } from "react";
import { ChevronDown, Pin } from "lucide-react";
import { useUpdate } from "../state/update";
import { noteLines } from "../lib/updates";

/**
 * The pinned app-update notice at the top of "What's New". It comes from the
 * shared update state, so the popup and this card always agree, and a
 * download started here shows its progress here too.
 */
export function PinnedUpdateCard() {
  const { update, busy, progress, error, install, later } = useUpdate();
  const [expanded, setExpanded] = useState(false);
  const [quiet, setQuiet] = useState(false);

  if (!update) return null;

  const lines = noteLines(update.notes, 12);
  const summary =
    lines.slice(0, 2).join(" · ") || "Bug fixes and improvements";

  const buttonLabel = busy
    ? progress !== null
      ? `Downloading… ${progress}%`
      : "Downloading…"
    : error
      ? "Retry"
      : "Download & Install";

  if (quiet) {
    return (
      <div className="pinned-update quiet">
        <div className="pinned-pin" aria-hidden="true">
          <Pin size={14} />
        </div>
        <span className="pinned-quiet-title">Update available — v{update.version}</span>
        <button className="pinned-quiet-show" onClick={() => setQuiet(false)}>
          Show
        </button>
      </div>
    );
  }

  return (
    <div className="pinned-update" role="group" aria-label="Pinned app update">
      <div className="pinned-head">
        <div className="pinned-pin" aria-hidden="true">
          <Pin size={14} />
        </div>
        <span className="pinned-label">Pinned</span>
        <span className="pinned-version">{update.tag}</span>
      </div>

      <div className="pinned-title">Update available — v{update.version}</div>

      <button
        className="pinned-summary"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
      >
        <span className={expanded ? "pinned-summary-text open" : "pinned-summary-text"}>
          {summary}
        </span>
        <ChevronDown size={15} className={expanded ? "pinned-chev open" : "pinned-chev"} />
      </button>

      {expanded && (
        <div className="pinned-notes">
          {lines.length > 0 ? (
            <ul>
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p>Bug fixes and improvements.</p>
          )}
        </div>
      )}

      {progress !== null && (
        <div
          className="update-progress"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="update-track">
            <span style={{ width: `${progress}%` }} />
          </div>
          <span className="update-percent">{progress}%</span>
        </div>
      )}

      {error && <p className="pinned-error">{error}</p>}

      <div className="pinned-actions">
        <button
          className="pinned-install"
          onClick={() => void install()}
          disabled={busy}
        >
          {buttonLabel}
        </button>
        <button
          className="pinned-later"
          onClick={() => {
            later();
            setQuiet(true);
          }}
          disabled={busy}
        >
          Later
        </button>
      </div>
    </div>
  );
}
