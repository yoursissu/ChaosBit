import type { Quality, Track } from "../../types";

/** Where a source gets its audio from. Only Piped exists today. */
export type SourceKind = "self-hosted-piped" | "public-piped" | "local";

export interface SearchCandidate {
  videoId: string;
  title: string;
  uploader?: string;
  duration?: number;
  /** 0–100 strict match score. */
  score: number;
  reasons: string[];
}

export interface TrackStream {
  url: string;
  videoId: string;
  duration: number;
  bitrate: number;
  itag?: number;
  mimeType: string;
  instance: string;
  source: "piped";
}

/** Why a resolve or playback attempt failed. UI actions use this, not text. */
export type FailureReason = "blocked" | "unreachable" | "no-match" | "no-stream" | "playback-error";

/** Where a source attempt failed, classified at the source layer. */
export type FailureCategory = "auth-wall" | "http-5xx" | "network" | "timeout" | "bad-data";

/** Error that carries a structured failure reason across module boundaries. */
export class PlaybackFailure extends Error {
  reason: FailureReason;
  category?: FailureCategory;
  serversTried?: number;
  serversBlocked?: number;
  constructor(
    reason: FailureReason,
    message: string,
    opts?: { category?: FailureCategory; serversTried?: number; serversBlocked?: number }
  ) {
    super(message);
    this.name = "PlaybackFailure";
    this.reason = reason;
    this.category = opts?.category;
    this.serversTried = opts?.serversTried;
    this.serversBlocked = opts?.serversBlocked;
  }
}

export interface ResolveAttempt {
  stage: string;
  instance: string;
  status?: number;
  error?: string;
  ok: boolean;
  at: number;
  ms?: number;
  /** Source-layer failure category. Missing on old records. */
  category?: FailureCategory;
}

export interface ResolveDiagnostic {
  trackId: string;
  title: string;
  artist: string;
  startedAt: number;
  finishedAt: number;
  source: "piped" | "none";
  quality?: Quality;
  itag?: number;
  mimeType?: string;
  bitrate?: number;
  videoId?: string;
  streamUrl?: string;
  attempts: ResolveAttempt[];
  error?: string;
  /** Structured reason for the failure, set when error is present. */
  reason?: FailureReason;
  /** Representative source-layer category for the failure. */
  category?: FailureCategory;
  /** Unique servers tried during the last attempt. */
  serversTried?: number;
  /** Unique servers that failed with an auth wall. */
  serversBlocked?: number;
  /** Matched candidates tried at the streams stage, best first. */
  candidates?: { videoId: string; title: string; score: number }[];
  /** Score of the candidate that served the stream. */
  matchScore?: number;
  /** Why the match passed or failed. */
  matchReasons?: string[];
  /** Instance that served the last successful stream. */
  servedBy?: string;
  /** Ranked source id chosen for the last successful stream. */
  servedBySource?: string;
}

/** Result of one health check on one source. */
export interface StageProbe {
  ok: boolean;
  at: number;
  ms?: number;
  status?: number;
  error?: string;
}

export interface SourceHealth {
  /** true only when the streams probe returned playable audio. */
  ok: boolean | null;
  at: number;
  ms?: number;
  status?: number;
  error?: string;
  /** Search stage result, when probed. */
  search?: StageProbe;
  /** Streams stage result, when probed. */
  streams?: StageProbe;
}

/**
 * One place a song can be played from. Piped instances are the only kind
 * today; a local file path is handled separately by the download manager.
 */
export interface MusicSource {
  /** Stable identifier, also used in diagnostics. */
  id: string;
  /** Human label for Stream Health. */
  label: string;
  kind: SourceKind;
  /** Lower is tried first. */
  rank: number;
  enabled: boolean;
  /** Base URL for network sources. */
  instance?: string;
  healthCheck(): Promise<SourceHealth>;
  /** Find the video id on this source. */
  search?(track: Track, diag?: ResolveDiagnostic): Promise<string | null>;
  /** Find up to five strict matches, best first. */
  searchCandidates?(
    track: Track,
    diag?: ResolveDiagnostic,
    signal?: AbortSignal
  ): Promise<SearchCandidate[]>;
  /** Resolve a full, playable stream on this source. */
  resolve(
    track: Track,
    quality?: Quality,
    videoId?: string,
    diag?: ResolveDiagnostic,
    signal?: AbortSignal
  ): Promise<TrackStream>;
}
