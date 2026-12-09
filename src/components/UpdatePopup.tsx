import { useUpdate } from "../state/update";
import { noteLines } from "../lib/updates";

/**
 * The update sheet shown once per release, on app open. It shares its state
 * with the pinned What's New card: "Later" closes the sheet only, and a
 * download started here also shows on the card.
 */
export function UpdatePopup() {
  const { update, promptOpen, busy, progress, error, install, later } = useUpdate();

  if (!update || !promptOpen) return null;

  const lines = noteLines(update.notes);

  return (
    <div className="update-scrim" role="presentation" onClick={later}>
      <div
        className="update-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="update-head">
          <h2 id="update-title">Update available</h2>
          <span className="update-version">{update.tag}</span>
        </div>

        <p className="update-label">What's new</p>
        <div className="update-notes">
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

        {error && <p className="update-error">{error}</p>}

        <div className="update-actions">
          <button className="update-install" onClick={() => void install()} disabled={busy}>
            {busy
              ? progress !== null
                ? `Downloading… ${progress}%`
                : "Downloading…"
              : error
                ? "Retry"
                : "Download & Install"}
          </button>
          <button className="update-later" onClick={later} disabled={busy}>
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
