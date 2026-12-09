/**
 * In-app updates for ChaosBit.
 *
 * No backend and no Firebase: the newest GitHub Release is the source of
 * truth. The release tag carries the version (`v1.0.6`) and the attached
 * `ChaosBit-v1.0.6.apk` asset carries the build.
 */
import { Capacitor } from "@capacitor/core";

const REPO = "yoursissu/ChaosBit";
const RELEASES_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const RELEASES_LIST_URL = `https://api.github.com/repos/${REPO}/releases`;
const CHECK_STAMP = "chaosbit:update:last-check:v1";
const LATER_STAMP = "chaosbit:update:later:v1";
const NOTICE_KEY = "chaosbit:update:notice:v1";
const ONE_DAY = 24 * 60 * 60 * 1000;

/** Inlined at build time from package.json (see vite.config.ts). */
declare const __APP_VERSION__: string;

export interface UpdateInfo {
  /** Version without the `v` prefix, for example `1.0.6`. */
  version: string;
  /** Display tag, for example `v1.0.6`. */
  tag: string;
  /** Release notes from GitHub. */
  notes: string;
  /** Direct download for the attached APK, or null when none is attached. */
  apkUrl: string | null;
  apkName: string;
  publishedAt: string;
  pageUrl: string;
}

/** Pulls `1.0.6` out of `v1.0.6`, `chaosbit_v1.0.6` or a title. */
export function parseVersion(raw: string): [number, number, number] {
  const match = String(raw).match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Numeric compare, so 1.0.10 is newer than 1.0.9. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

/** Installed version: from the native app when available, else the build. */
export async function installedVersion(): Promise<string> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { App } = await import("@capacitor/app");
      const info = await App.getInfo();
      if (info?.version) return info.version;
    }
  } catch {
    /* fall through to the build version */
  }
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";
}

function readNumber(key: string): number | null {
  try {
    const raw = Number(localStorage.getItem(key));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

function cleared(): boolean {
  const at = readNumber(CHECK_STAMP);
  return at !== null && Date.now() - at < ONE_DAY;
}

/** True when the app has not looked for an update in the last day. */
export function dueForCheck(): boolean {
  return !cleared();
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** The version the user sent to the background with "Later", if still today. */
export function postponedVersion(): string | null {
  try {
    const raw = localStorage.getItem(LATER_STAMP);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { version?: string; at?: number };
    if (!parsed.version || !parsed.at) return null;
    return Date.now() - parsed.at < ONE_DAY ? parsed.version : null;
  } catch {
    return null;
  }
}

/** "Later" hides this version until the next day. */
export function postpone(version: string): void {
  try {
    localStorage.setItem(LATER_STAMP, JSON.stringify({ version, at: Date.now() }));
  } catch {
    /* storage full */
  }
}

/** A dismissed version must not pop up again today. */
export function shouldPrompt(info: UpdateInfo): boolean {
  return postponedVersion() !== info.version;
}

/**
 * Keeps the newest update so the What's New tab can pin it. The full info is
 * stored, because the pinned card must be able to download the APK without a
 * second network check.
 */
export function saveNotice(info: UpdateInfo | null): void {
  try {
    if (!info) {
      localStorage.removeItem(NOTICE_KEY);
      return;
    }
    localStorage.setItem(NOTICE_KEY, JSON.stringify(info));
  } catch {
    /* storage full */
  }
}

/** The saved update, or null when there is none (or it has no APK yet). */
export function readNotice(): UpdateInfo | null {
  try {
    const raw = localStorage.getItem(NOTICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UpdateInfo>;
    if (!parsed.version || !parsed.apkUrl) return null;
    return {
      version: parsed.version,
      tag: parsed.tag ?? `v${parsed.version}`,
      notes: parsed.notes ?? "",
      apkUrl: parsed.apkUrl,
      apkName: parsed.apkName || `ChaosBit-v${parsed.version}.apk`,
      publishedAt: parsed.publishedAt ?? "",
      pageUrl: parsed.pageUrl ?? `https://github.com/${REPO}/releases`,
    };
  } catch {
    return null;
  }
}

/** Turns GitHub release Markdown into short plain lines. */
export function noteLines(notes: string, max = 8): string[] {
  const raw = notes.split(/\r?\n/);
  // Prefer the release bullet points; fall back to plain lines.
  const bullets = raw.filter((line) => /^\s*[-*•]\s+/.test(line));
  const source = bullets.length >= 2 ? bullets : raw;
  return source
    .map((line) =>
      line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/[*_`~]/g, "")
        .replace(/^#{1,6}\s*/, "")
        .replace(/^>\s?/, "")
        .replace(/^[-–•]\s*/, "")
        .replace(/^\d+\.\s*/, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((line) => line.length > 2 && !/^[-–—]+$/.test(line))
    .slice(0, max);
}

/** One readable line for the notifications panel. */
export function noticeSummary(notes: string): string {
  const line = noteLines(notes, 2).join(" · ") || "Bug fixes and improvements";
  return line.length > 120 ? `${line.slice(0, 117)}…` : line;
}

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  created_at?: string;
  html_url?: string;
  assets?: GithubAsset[];
}

/**
 * Asks GitHub for the newest release. Returns null when the app is current,
 * offline, already checked today (unless forced) or the request failed.
 */
export async function checkForUpdate(force = false): Promise<UpdateInfo | null> {
  if (!isOnline()) return null;
  if (!force && cleared()) return null;

  let release: GithubRelease;
  try {
    const res = await fetch(RELEASES_URL, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    release = (await res.json()) as GithubRelease;
  } catch {
    return null;
  }

  try {
    localStorage.setItem(CHECK_STAMP, String(Date.now()));
  } catch {
    /* storage full */
  }

  if (!release || release.draft || release.prerelease) return null;

  const version = parseVersion(release.tag_name ?? release.name ?? "");
  if (version[0] === 0 && version[1] === 0 && version[2] === 0) return null;

  const installed = parseVersion(await installedVersion());
  if (compareVersions(version.join("."), installed.join(".")) <= 0) return null;

  const apk = (release.assets ?? []).find((a) => /\.apk$/i.test(a.name ?? ""));
  // A release without an installable file is not an update for this app.
  if (!apk?.browser_download_url) return null;
  const semver = version.join(".");

  return {
    version: semver,
    tag: `v${semver}`,
    notes: (release.body ?? "").trim(),
    apkUrl: apk?.browser_download_url ?? null,
    apkName: apk?.name || `ChaosBit-v${semver}.apk`,
    publishedAt: release.published_at ?? release.created_at ?? "",
    pageUrl: release.html_url ?? `https://github.com/${REPO}/releases`,
  };
}

/**
 * Downloads the release APK into the app cache and opens it with the Android
 * installer. Rejects with a readable message when that is not possible.
 */
export async function downloadAndInstall(
  info: UpdateInfo,
  onProgress: (percent: number) => void
): Promise<void> {
  if (!info.apkUrl) {
    throw new Error("This release has no APK attached yet.");
  }
  if (!Capacitor.isNativePlatform()) {
    // Never send people to GitHub: installing works inside the Android app only.
    throw new Error("Updates install inside the ChaosBit Android app.");
  }
  await installApk(info.apkUrl, info.apkName || `ChaosBit-${info.tag}.apk`, onProgress);
}

/* ---------------------------------------------------------------------------
   Catalogue: the app's version history, read from the public GitHub Releases
   API. No token, no backend. Cached for six hours, newest first.
   ------------------------------------------------------------------------- */

const CATALOGUE_KEY = "chaosbit:catalogue:v1";
const CATALOGUE_TTL = 6 * 60 * 60 * 1000;

export interface CatalogueEntry {
  /** The release tag, shown as the version, e.g. v1.0.7. */
  version: string;
  title: string;
  notes: string;
  publishedAt: string;
  apkUrl: string | null;
  apkName: string;
  pageUrl: string;
}

export interface CatalogueCache {
  at: number;
  entries: CatalogueEntry[];
}

export function readCatalogueCache(): CatalogueCache | null {
  try {
    const raw = localStorage.getItem(CATALOGUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CatalogueCache;
    if (!Array.isArray(parsed.entries)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCatalogueCache(entries: CatalogueEntry[]): void {
  try {
    localStorage.setItem(CATALOGUE_KEY, JSON.stringify({ at: Date.now(), entries }));
  } catch {
    /* quota */
  }
}

/** True when the stored catalogue is older than six hours (or missing). */
export function catalogueDue(): boolean {
  const cache = readCatalogueCache();
  if (!cache) return true;
  return Date.now() - cache.at > CATALOGUE_TTL;
}

interface GithubReleaseFull extends GithubRelease {
  id?: number;
  html_url?: string;
  assets?: GithubAsset[];
}

/**
 * Published APK releases, newest first. Drafts, prereleases and releases with
 * no `.apk` file are dropped. Throws when GitHub cannot be reached.
 */
export async function fetchCatalogue(): Promise<CatalogueEntry[]> {
  const res = await fetch(`${RELEASES_LIST_URL}?per_page=30`, {
    headers: { Accept: "application/vnd.github+json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const list = (await res.json()) as GithubReleaseFull[];
  if (!Array.isArray(list)) throw new Error("Unexpected GitHub response");

  const entries: CatalogueEntry[] = [];
  const seen = new Set<string>();
  for (const release of list) {
    if (!release || release.draft || release.prerelease) continue;
    const tag = (release.tag_name ?? "").trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    const apk = (release.assets ?? []).find((a) => /\.apk$/i.test(a.name ?? ""));
    if (!apk?.browser_download_url) continue;
    seen.add(key);
    entries.push({
      version: tag,
      title: (release.name ?? tag).trim(),
      notes: (release.body ?? "").trim(),
      publishedAt: release.published_at ?? release.created_at ?? "",
      apkUrl: apk.browser_download_url,
      apkName: apk.name || `ChaosBit-${tag}.apk`,
      pageUrl: release.html_url ?? `https://github.com/${REPO}/releases/tag/${encodeURIComponent(tag)}`,
    });
  }

  entries.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  writeCatalogueCache(entries);
  return entries;
}

/** Downloads an APK link and opens the Android installer (browser: new tab). */
export async function installApk(
  url: string,
  name: string,
  onProgress: (percent: number) => void
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    window.open(url, "_blank", "noopener,noreferrer");
    onProgress(100);
    return;
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { FileOpener } = await import("@capawesome-team/capacitor-file-opener");
  onProgress(0);
  const handle = await Filesystem.addListener("progress", (status) => {
    if (status.contentLength > 0) {
      const percent = Math.round((status.bytes / status.contentLength) * 100);
      onProgress(Math.max(1, Math.min(99, percent)));
    }
  });
  try {
    try {
      await Filesystem.downloadFile({
        url,
        path: name,
        directory: Directory.Cache,
        progress: true,
        recursive: true,
      });
    } catch {
      throw new Error("Download failed — check your connection and try again.");
    }
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
    onProgress(100);
    try {
      await FileOpener.openFile({
        path: uri,
        mimeType: "application/vnd.android.package-archive",
      });
    } catch {
      throw new Error(
        "Allow ChaosBit to install unknown apps in Settings, then tap Retry."
      );
    }
  } finally {
    await handle.remove().catch(() => undefined);
  }
}
