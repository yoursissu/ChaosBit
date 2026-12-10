import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { useUpdate } from "../state/update";
import { installedVersion } from "../lib/updates";
import { logEvent, readLogs, clearLogs, exportLogsText, type LogEntry } from "../lib/appLog";
import { thirdPartyLibs, type ThirdPartyLib } from "../data/thirdPartyLibs";
import { Capacitor } from "@capacitor/core";

const AUTO_KEY = "chaosbit:about:autoCheck:v1";
const RELEASE_KEY = "chaosbit:about:releaseNotifications:v1";
const LAST_CHECK_KEY = "chaosbit:update:last-check:v1";

function readBool(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}

async function openUrl(url: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function formatChecked(ts: string | null): string {
  if (!ts) return "";
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function AboutView() {
  const { toast } = useApp();
  const { t } = useI18n();
  const update = useUpdate();

  const [version, setVersion] = useState("");
  const [autoCheck, setAutoCheck] = useState<boolean>(() => readBool(AUTO_KEY));
  const [releaseNotif, setReleaseNotif] = useState<boolean>(() => readBool(RELEASE_KEY));
  const [lastChecked, setLastChecked] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_CHECK_KEY);
    } catch {
      return null;
    }
  });
  const [checking, setChecking] = useState(false);
  const [subPage, setSubPage] = useState<"none" | "libs" | "log">("none");

  useEffect(() => {
    void installedVersion().then(setVersion);
  }, []);

  const toggleAuto = (v: boolean) => {
    setAutoCheck(v);
    try {
      localStorage.setItem(AUTO_KEY, String(v));
    } catch {
      /* ignore */
    }
    logEvent("Updates", `Automatic update check ${v ? "enabled" : "disabled"}`);
  };

  const toggleRelease = (v: boolean) => {
    setReleaseNotif(v);
    try {
      localStorage.setItem(RELEASE_KEY, String(v));
    } catch {
      /* ignore */
    }
    logEvent("Updates", `Release notifications ${v ? "enabled" : "disabled"}`);
  };

  const copyVersion = () => {
    void navigator.clipboard?.writeText(`v${version}`).then(
      () => toast(t("about.versionCopied")),
      () => toast("Could not copy")
    );
  };

  const checkUpdate = async () => {
    if (checking) return;
    setChecking(true);
    toast(t("about.checking"));
    try {
      const result = await update.check(true);
      try {
        setLastChecked(localStorage.getItem(LAST_CHECK_KEY));
      } catch {
        /* ignore */
      }
      logEvent("Updates", "Manual update check completed");
      if (result) {
        toast(t("about.newerFound"));
      } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
        toast(t("about.offlineError"));
      } else {
        toast(t("about.latest"));
      }
    } catch {
      toast(t("about.offlineError"));
    } finally {
      setChecking(false);
    }
  };

  const checkedText = formatChecked(lastChecked);
  const lastCheckedSubtitle = checkedText
    ? `${t("about.lastChecked")} ${checkedText}`
    : t("about.neverChecked");

  if (subPage === "libs") {
    return <LibsPage onBack={() => setSubPage("none")} t={t} />;
  }
  if (subPage === "log") {
    return <LogPage onBack={() => setSubPage("none")} toast={toast} t={t} />;
  }

  return (
    <div className="view about-page">
      <header className="view-head">
        <h1>{t("about.title")}</h1>
      </header>

      <div className="about-identity">
        <img src="/icons/icon-192.png" alt="ChaosBit" className="about-app-icon" />
        <div className="about-identity-text">
          <div className="about-app-name">ChaosBit</div>
          <div className="about-app-version">v{version}</div>
          <p className="about-app-tagline">{t("about.appTagline")}</p>
        </div>
      </div>

      <section className="about-section">
        <div className="about-section-label">{t("about.sectionAbout")}</div>
        <div className="about-card">
          <button className="about-row" onClick={copyVersion} type="button">
            <div className="about-row-text">
              <strong>{t("about.version")}</strong>
              <em>v{version}</em>
            </div>
          </button>

          <div className="about-row about-row-static">
            <div className="about-row-text">
              <strong>{t("about.autoCheck")}</strong>
              <em>{t("about.autoCheckHint")}</em>
            </div>
            <button
              className={`switch ${autoCheck ? "on" : ""}`}
              onClick={() => toggleAuto(!autoCheck)}
              aria-pressed={autoCheck}
              aria-label={t("about.autoCheck")}
              type="button"
            >
              <span />
            </button>
          </div>

          <button
            className="about-row"
            onClick={() => void openUrl("https://github.com/yoursissu/ChaosBit/releases")}
            type="button"
          >
            <div className="about-row-text">
              <strong>{t("about.updateChannel")}</strong>
              <em>{t("about.updateChannelValue")}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <button className="about-row" onClick={() => void checkUpdate()} type="button" disabled={checking}>
            <div className="about-row-text">
              <strong>{t("about.checkUpdate")}</strong>
              <em>{lastCheckedSubtitle}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <button
            className="about-row"
            onClick={() => void openUrl("https://github.com/yoursissu")}
            type="button"
          >
            <div className="about-row-text">
              <strong>{t("about.author")}</strong>
              <em>yoursissu</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <button
            className="about-row"
            onClick={() => void openUrl("https://github.com/yoursissu")}
            type="button"
          >
            <div className="about-row-text">
              <strong>{t("about.followGithub")}</strong>
              <em>@yoursissu</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <button
            className="about-row"
            onClick={() => void openUrl("https://github.com/yoursissu/ChaosBit/releases")}
            type="button"
          >
            <div className="about-row-text">
              <strong>{t("about.developerBlog")}</strong>
              <em>{t("about.developerBlogHint")}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <div className="about-row about-row-static">
            <div className="about-row-text">
              <strong>{t("about.releaseNotifications")}</strong>
              <em>{t("about.releaseNotificationsHint")}</em>
            </div>
            <button
              className={`switch ${releaseNotif ? "on" : ""}`}
              onClick={() => toggleRelease(!releaseNotif)}
              aria-pressed={releaseNotif}
              aria-label={t("about.releaseNotifications")}
              type="button"
            >
              <span />
            </button>
          </div>

          <button
            className="about-row"
            onClick={() => {
              try { localStorage.removeItem("chaosbit:onboarded:v1"); } catch { /* ignore */ }
              window.dispatchEvent(new Event("chaosbit:replay-onboarding"));
            }}
            type="button"
          >
            <div className="about-row-text">
              <strong>{t("about.replayIntro")}</strong>
              <em>{t("about.replayIntroHint")}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>

          <button className="about-row" onClick={() => setSubPage("libs")} type="button">
            <div className="about-row-text">
              <strong>{t("about.thirdParty")}</strong>
              <em>{t("about.thirdPartyHint")}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>
        </div>
      </section>

      <section className="about-section">
        <div className="about-section-label">{t("about.sectionDeveloper")}</div>
        <div className="about-card">
          <button className="about-row" onClick={() => setSubPage("log")} type="button">
            <div className="about-row-text">
              <strong>{t("about.appLog")}</strong>
              <em>{t("about.appLogHint")}</em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>
        </div>
      </section>

      <footer className="about-footer">
        <div>@2026 ChaosBit v{version}</div>
        <div>yoursissu</div>
      </footer>
      <div className="about-spacer" />
    </div>
  );
}

function LibsPage({ onBack, t }: { onBack: () => void; t: (k: string) => string }) {
  const libs: ThirdPartyLib[] = thirdPartyLibs();
  return (
    <div className="view about-page">
      <header className="about-subhead">
        <button className="nav-arrow" onClick={onBack} aria-label="Back" type="button">
          <ArrowLeft size={17} />
        </button>
        <h1>{t("about.libsTitle")}</h1>
      </header>
      <div className="about-card">
        {libs.map((lib) => (
          <button
            key={lib.name}
            className="about-row"
            onClick={() => void openUrl(lib.url)}
            type="button"
          >
            <div className="about-row-text">
              <strong>{lib.name}</strong>
              <em>
                {lib.version} · {lib.license}
              </em>
            </div>
            <ChevronRight size={16} className="about-chev" />
          </button>
        ))}
      </div>
      <div className="about-spacer" />
    </div>
  );
}

function LogPage({ onBack, toast, t }: { onBack: () => void; toast: (m: string) => void; t: (k: string) => string }) {
  const [filter, setFilter] = useState<"All" | "Errors" | "Playback" | "Updates">("All");
  const [logs, setLogs] = useState<LogEntry[]>(() => readLogs());

  useEffect(() => {
    setLogs(readLogs());
  }, []);

  const filtered = logs.filter((e) => {
    if (filter === "All") return true;
    if (filter === "Errors") return e.level === "error";
    if (filter === "Playback") return e.category === "Playback";
    if (filter === "Updates") return e.category === "Updates";
    return true;
  });

  const doExport = () => {
    const text = exportLogsText();
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chaosbit-log-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast(t("about.export"));
  };

  const clearAll = () => {
    clearLogs();
    setLogs([]);
  };

  return (
    <div className="view about-page">
      <header className="about-subhead">
        <button className="nav-arrow" onClick={onBack} aria-label="Back" type="button">
          <ArrowLeft size={17} />
        </button>
        <h1>{t("about.logTitle")}</h1>
      </header>

      <div className="about-filter-row">
        {(["All", "Errors", "Playback", "Updates"] as const).map((f) => (
          <button
            key={f}
            className={`chip ${filter === f ? "active" : ""}`}
            onClick={() => setFilter(f)}
            type="button"
          >
            {f === "All"
              ? t("about.filterAll")
              : f === "Errors"
                ? t("about.filterErrors")
                : f === "Playback"
                  ? t("about.filterPlayback")
                  : t("about.filterUpdates")}
          </button>
        ))}
      </div>

      <div className="row-actions" style={{ justifyContent: "flex-start", gap: 8 }}>
        <button className="pill-btn accent" onClick={doExport} type="button">
          {t("about.export")}
        </button>
        <button className="pill-btn danger" onClick={clearAll} type="button">
          Clear
        </button>
      </div>

      <div className="about-card">
        {filtered.length === 0 ? (
          <div className="about-empty">{t("about.noLogs")}</div>
        ) : (
          filtered.map((e) => (
            <div key={e.id} className="about-log-row">
              <div className="about-log-meta">
                {new Date(e.at).toLocaleString()} · {e.level.toUpperCase()} · {e.category}
              </div>
              <div className="about-log-msg">{e.message}</div>
            </div>
          ))
        )}
      </div>
      <div className="about-spacer" />
    </div>
  );
}
