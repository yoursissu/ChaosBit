/**
 * Public stream API. The Piped mechanics live in sources/pipedSource.ts and
 * the ranked fallback lives in sources/registry.ts. Everything below keeps
 * the old import paths working.
 */
import type { Quality, Track } from "../types";
import type { TrackStream } from "./sources/types";
import { resolveTrackStreamViaRegistry } from "./sources/registry";

export type {
  FailureCategory,
  FailureReason,
  MusicSource,
  ResolveAttempt,
  ResolveDiagnostic,
  SourceHealth,
  SourceKind,
  TrackStream,
} from "./sources/types";

export { PlaybackFailure } from "./sources/types";

export {
  scrubDiagnostic,
  scrubDiagnostics,
  stripUrl,
  hostOfUrl,
  retryAfterServerChange,
  shouldAutoRetryPlayback,
  clearServerWall,
  getServerWall,
  rememberServerWall,
} from "./sources/failure";

export type { DayStats } from "./sources/failure";

export type {
  InstanceHealth,
  InstanceStatus,
  StageHealth,
} from "./sources/pipedSource";

export {
  PIPED_INSTANCES,
  checkAllHosts,
  healthCheckInstance,
  clearInstanceHealth,
  clearStreamCache,
  getCustomPipedInstance,
  getDayStats,
  getHealthEvents,
  getInstanceHealth,
  getLastPlaybackDiagnostic,
  getLastResolveDiagnostic,
  getPipedInstanceList,
  getResolveDiagnosticHistory,
  isSimulateBlocked,
  isSimulateUnreachable,
  pipedInstances,
  pipedInstancesLegacy,
  recordPlaybackError,
  setCustomPipedInstance,
  setPipedInstance,
  setSimulateBlocked,
  setSimulateUnreachable,
} from "./sources/pipedSource";

export {
  lastServedSource,
  listSources,
  refreshSourceHealth,
  subscribeResolveStatus,
  getResolveStatus,
} from "./sources/registry";

export type { ResolveStatus } from "./sources/registry";

/** Resolve a full song through the ranked source registry. */
export function resolveTrackStream(track: Track, force = false, quality?: Quality): Promise<TrackStream> {
  return resolveTrackStreamViaRegistry(track, force, quality);
}
