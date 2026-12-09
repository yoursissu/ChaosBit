import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  checkForUpdate,
  compareVersions,
  downloadAndInstall,
  dueForCheck,
  installedVersion,
  postpone,
  readNotice,
  saveNotice,
  shouldPrompt,
  type UpdateInfo,
} from "../lib/updates";

/**
 * One shared in-app update state. The popup and the pinned What's New card
 * read the same update, the same download progress and the same error, so a
 * second download can never start.
 */
interface UpdateContextValue {
  /** The newer release, or null when the app is current. */
  update: UpdateInfo | null;
  /** True when the "Update available" popup should be shown. */
  promptOpen: boolean;
  busy: boolean;
  progress: number | null;
  error: string | null;
  /** Asks GitHub, at most once a day unless `force` is set. */
  check: (force?: boolean) => Promise<UpdateInfo | null>;
  /** Downloads the APK and opens the Android installer. */
  install: () => Promise<void>;
  /** "Later": close the popup for today, keep the pinned card. */
  later: () => void;
}

const UpdateContext = createContext<UpdateContextValue | null>(null);

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateRef = useRef<UpdateInfo | null>(null);
  const busyRef = useRef(false);
  const checkingRef = useRef(false);

  const apply = useCallback((info: UpdateInfo | null) => {
    updateRef.current = info;
    setUpdate(info);
    saveNotice(info);
  }, []);

  /** Keeps the notice only while it is strictly newer than what is installed. */
  const accept = useCallback(
    async (info: UpdateInfo): Promise<UpdateInfo | null> => {
      const installed = await installedVersion();
      if (compareVersions(info.version, installed) <= 0) {
        apply(null);
        setPromptOpen(false);
        return null;
      }
      apply(info);
      if (shouldPrompt(info)) setPromptOpen(true);
      return info;
    },
    [apply]
  );

  const check = useCallback(
    async (force = false): Promise<UpdateInfo | null> => {
      if (checkingRef.current) return updateRef.current;
      checkingRef.current = true;
      try {
        const found = await checkForUpdate(force);
        if (found) return await accept(found);
        // No newer release, or the request failed: trust what is stored, but
        // drop it when the installed version has caught up.
        const saved = readNotice();
        if (saved) return await accept(saved);
        apply(null);
        return null;
      } catch {
        return updateRef.current;
      } finally {
        checkingRef.current = false;
      }
    },
    [apply, accept]
  );

  // On app open: restore the pinned card, then check quietly after the UI settles.
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    void (async () => {
      const saved = readNotice();
      if (saved && !cancelled) await accept(saved);
      // Automatic check only runs when the user has not disabled it.
      let autoCheck = true;
      try {
        autoCheck = localStorage.getItem("chaosbit:about:autoCheck:v1") !== "false";
      } catch {
        autoCheck = true;
      }
      if (cancelled || !autoCheck || !dueForCheck()) return;
      timer = window.setTimeout(() => {
        if (!cancelled) void check();
      }, 2500);
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accept, check]);

  const install = useCallback(async () => {
    const info = updateRef.current;
    if (!info || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      await downloadAndInstall(info, setProgress);
      setProgress(100);
    } catch (err) {
      setProgress(null);
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Download failed — check your connection and try again."
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const later = useCallback(() => {
    const info = updateRef.current;
    if (info) postpone(info.version);
    setPromptOpen(false);
  }, []);

  return (
    <UpdateContext.Provider
      value={{ update, promptOpen, busy, progress, error, check, install, later }}
    >
      {children}
    </UpdateContext.Provider>
  );
}

export function useUpdate() {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error("useUpdate must be used within UpdateProvider");
  return ctx;
}
