export type VersionStatus = "latest" | "older" | "coming-soon";

export interface VersionEntry {
  version: string;
  date: string;
  title: string;
  changes: string[];
  status: VersionStatus;
}

export const VERSIONS: VersionEntry[] = [
  { version: "v2.1", date: "Dec 2026", title: "Notification Panel", changes: ["Simple dropdown panel", "Two-tab layout", "Flat minimal design"], status: "latest" },
  { version: "v2.0", date: "Nov 2026", title: "Dynamic Theming", changes: ["Palette theming", "Glass UI"], status: "older" },
  { version: "v1.5", date: "Oct 2026", title: "Scrobbling", changes: ["Last.fm", "ListenBrainz"], status: "older" },
  { version: "v1.2", date: "Sep 2026", title: "Sources", changes: ["Pluggable sources", "JioSaavn"], status: "older" },
  { version: "v1.0", date: "Aug 2026", title: "Initial Release", changes: ["Player", "Queue"], status: "older" },
  { version: "v2.2", date: "Soon", title: "Coming Soon", changes: ["Automix", "Chromecast"], status: "coming-soon" },
];
