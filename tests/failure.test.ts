import test from "node:test";
import assert from "node:assert/strict";
import {
  SERVER_WALL_TTL_MS,
  appendPlaybackAttempt,
  classifyFailureCategory,
  clearServerWall,
  formatPlaybackErrorDetail,
  getServerWall,
  hostOfUrl,
  nextDayStats,
  normalizeDayStats,
  reasonFromAttemptCategories,
  reasonLabel,
  rememberServerWall,
  retryAfterServerChange,
  scrubDiagnostic,
  scrubUrlText,
  shouldAutoRetryPlayback,
  stripUrl,
} from "../src/lib/sources/failure.ts";
import type { ResolveDiagnostic } from "../src/lib/sources/types.ts";

test("classifies source failures by status, timeout and network kind", () => {
  assert.equal(classifyFailureCategory({ status: 403, message: "LOGIN_REQUIRED" }), "auth-wall");
  assert.equal(classifyFailureCategory({ status: 503, message: "Service unreachable" }), "http-5xx");
  assert.equal(classifyFailureCategory({ timedOut: true, message: "Request timed out" }), "timeout");
  assert.equal(classifyFailureCategory({ message: "Request timed out" }), "timeout");
  assert.equal(classifyFailureCategory({ message: "Failed to fetch", network: true }), "network");
  assert.equal(classifyFailureCategory({ message: "Not JSON" }), "bad-data");
  assert.equal(classifyFailureCategory({ status: 200, message: "LOGIN_REQUIRED" }), "auth-wall");
});

test("decides blocked and unreachable from categories only", () => {
  assert.equal(reasonFromAttemptCategories(["auth-wall", "auth-wall"]), "blocked");
  assert.equal(reasonFromAttemptCategories(["auth-wall", "network"]), "blocked");
  assert.equal(reasonFromAttemptCategories(["network", "timeout", "http-5xx"]), "unreachable");
  assert.equal(reasonFromAttemptCategories(["bad-data", "bad-data"]), null);
  assert.equal(reasonFromAttemptCategories(["auth-wall", "bad-data"]), null);
  assert.equal(reasonFromAttemptCategories([undefined, undefined]), null);
  assert.equal(reasonFromAttemptCategories([]), null);
});

test("fast-fail wall cache expires after five minutes and clears on demand", () => {
  clearServerWall();
  assert.equal(getServerWall(1000), null);

  rememberServerWall(
    { category: "auth-wall", serversTried: 3, serversBlocked: 3, attempts: [] },
    1000
  );
  assert.equal(getServerWall(1000 + SERVER_WALL_TTL_MS)?.serversTried, 3);
  assert.equal(getServerWall(1000 + SERVER_WALL_TTL_MS + 1), null);

  rememberServerWall(
    { category: "auth-wall", serversTried: 2, serversBlocked: 2, attempts: [] },
    2000
  );
  clearServerWall();
  assert.equal(getServerWall(2000), null);
});

test("auto-retry runs once only for blocked or unreachable playback errors", () => {
  assert.equal(shouldAutoRetryPlayback({ state: "error", reason: "blocked" }), true);
  assert.equal(shouldAutoRetryPlayback({ state: "error", reason: "unreachable" }), true);
  assert.equal(shouldAutoRetryPlayback({ state: "error", reason: "no-stream" }), false);
  assert.equal(shouldAutoRetryPlayback({ state: "error", reason: "playback-error" }), false);
  assert.equal(shouldAutoRetryPlayback({ state: "playing", reason: "blocked" }), false);

  let calls = 0;
  const retried = retryAfterServerChange({ state: "error", reason: "blocked" }, () => {
    calls += 1;
  });
  assert.equal(retried, true);
  assert.equal(calls, 1);

  calls = 0;
  retryAfterServerChange({ state: "error", reason: "no-match" }, () => {
    calls += 1;
  });
  assert.equal(calls, 0);
});

test("URL scrubbing removes credentials, query tokens and fragments", () => {
  const full = "https://user:pass@cdn.example.com/audio/track.mp3?token=secret&expires=99#frag";
  assert.equal(stripUrl(full), "https://cdn.example.com/audio/track.mp3");
  assert.equal(hostOfUrl(full), "cdn.example.com");

  const text = `failed loading ${full} now`;
  const scrubbed = scrubUrlText(text);
  assert.equal(scrubbed.includes("secret"), false);
  assert.equal(scrubbed.includes("token"), false);
  assert.equal(scrubbed.includes("frag"), false);
  assert.equal(scrubbed.includes("https://cdn.example.com/audio/track.mp3"), true);
});

test("playback error detail stores host and stripped URL only", () => {
  const detail = formatPlaybackErrorDetail(
    "https://cdn.example.com/audio/track.mp3?token=secret&sig=abc",
    "audio/mp4",
    4
  );
  assert.equal(detail.includes("secret"), false);
  assert.equal(detail.includes("sig="), false);
  assert.equal(detail.includes("host=cdn.example.com"), true);
  assert.equal(detail.includes("url=https://cdn.example.com/audio/track.mp3"), true);
});

test("diagnostic scrubbing removes stream URLs and keeps old records safe", () => {
  const old: ResolveDiagnostic = {
    trackId: "t1",
    title: "Song",
    artist: "Artist",
    startedAt: 1,
    finishedAt: 2,
    source: "piped",
    streamUrl: "https://cdn.example.com/a.mp3?token=secret",
    error: "failed https://cdn.example.com/a.mp3?token=secret",
    attempts: [
      {
        stage: "streams",
        instance: "https://piped.example.com?key=abc",
        status: 403,
        error: "url https://cdn.example.com/b?token=secret",
        ok: false,
        at: 3,
      },
    ],
  };
  const clean = scrubDiagnostic(old);
  assert.equal(clean.streamUrl, "https://cdn.example.com/a.mp3");
  assert.equal(clean.error?.includes("secret"), false);
  assert.equal(clean.attempts[0].error?.includes("secret"), false);
  assert.equal(clean.reason, undefined);
  assert.equal(reasonLabel(clean.reason), "unknown");
  assert.equal(reasonLabel("blocked"), "blocked");
});

test("day stats survive many resolves and reset on a new day", () => {
  const day1 = new Date(2026, 11, 15, 10, 0, 0);
  const day2 = new Date(2026, 11, 16, 10, 0, 0);
  let stats = normalizeDayStats(null, day1);
  assert.equal(stats.attempts, 0);
  for (let i = 0; i < 6; i += 1) stats = nextDayStats(stats, i % 2 === 0, day1);
  assert.equal(stats.attempts, 6);
  assert.equal(stats.success, 3);
  assert.equal(stats.fail, 3);

  assert.deepEqual(normalizeDayStats(stats, day2), {
    date: "2026-12-16",
    attempts: 0,
    success: 0,
    fail: 0,
  });
  const next = nextDayStats(stats, false, day2);
  assert.equal(next.attempts, 1);
  assert.equal(next.success, 0);
  assert.equal(next.fail, 1);
});

test("playback error appends its own staged attempt and keeps resolve error", () => {
  const diag: ResolveDiagnostic = {
    trackId: "t1",
    title: "Song",
    artist: "Artist",
    startedAt: 1,
    finishedAt: 2,
    source: "none",
    reason: "blocked",
    category: "auth-wall",
    error: "Public song servers are blocked",
    attempts: [
      { stage: "streams", instance: "a.example", ok: false, at: 3, category: "auth-wall" },
    ],
  };
  const detail = formatPlaybackErrorDetail("https://cdn.example.com/a.mp3?token=secret", "audio/mp4", 4);
  const next = appendPlaybackAttempt(diag, detail, "cdn.example.com", 10);
  assert.equal(next.error, "Public song servers are blocked");
  assert.equal(next.reason, "blocked");
  assert.equal(next.attempts.length, 2);
  const playback = next.attempts[1];
  assert.equal(playback.stage, "playback");
  assert.equal(playback.ok, false);
  assert.equal(playback.instance, "cdn.example.com");
  assert.equal(playback.error?.includes("secret"), false);
});
