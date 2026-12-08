import { createContext, useContext, useState } from "react";

export interface Release {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  releasedAt: string;
  isNew: boolean;
}

export interface Version {
  version: string;
  date: string;
  title: string;
  changes: string[];
  isLatest: boolean;
  isUpcoming: boolean;
}

const INITIAL_RELEASES: Release[] = [
  { id: "r1", title: "Neon Skies", artist: "Astra", artworkUrl: "https://picsum.photos/seed/r1/80/80", releasedAt: "2h ago", isNew: true },
  { id: "r2", title: "Voltage", artist: "Kiro", artworkUrl: "https://picsum.photos/seed/r2/80/80", releasedAt: "5h ago", isNew: true },
  { id: "r3", title: "Pulse", artist: "Nova", artworkUrl: "https://picsum.photos/seed/r3/80/80", releasedAt: "Yesterday", isNew: true },
  { id: "r4", title: "Echo", artist: "Lumen", artworkUrl: "https://picsum.photos/seed/r4/80/80", releasedAt: "2d ago", isNew: false },
  { id: "r5", title: "Drift", artist: "Sol", artworkUrl: "https://picsum.photos/seed/r5/80/80", releasedAt: "3d ago", isNew: false },
];

const INITIAL_VERSIONS: Version[] = [
  { version: "v2.1", date: "Dec 2026", title: "Notification Panel", changes: ["Simple dropdown panel", "Two-tab layout", "Flat minimal design"], isLatest: true, isUpcoming: false },
  { version: "v2.0", date: "Nov 2026", title: "Dynamic Theming", changes: ["Palette theming", "Glass UI"], isLatest: false, isUpcoming: false },
  { version: "v1.5", date: "Oct 2026", title: "Scrobbling", changes: ["Last.fm", "ListenBrainz"], isLatest: false, isUpcoming: false },
  { version: "v1.2", date: "Sep 2026", title: "Sources", changes: ["Pluggable sources", "JioSaavn"], isLatest: false, isUpcoming: false },
  { version: "v1.0", date: "Aug 2026", title: "Initial Release", changes: ["Player", "Queue"], isLatest: false, isUpcoming: false },
  { version: "v2.2", date: "Soon", title: "Coming Soon", changes: ["Automix", "Chromecast"], isLatest: false, isUpcoming: true },
];

interface NotificationContextValue {
  releases: Release[];
  versions: Version[];
  markReleaseSeen: (id: string) => void;
  markAllRead: () => void;
  unheard: number;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [releases, setReleases] = useState<Release[]>(INITIAL_RELEASES);

  const markReleaseSeen = (id: string) => {
    setReleases((prev) => prev.map((r) => (r.id === id ? { ...r, isNew: false } : r)));
  };

  const markAllRead = () => {
    setReleases((prev) => prev.map((r) => ({ ...r, isNew: false })));
  };

  const unheard = releases.filter((r) => r.isNew).length;

  return (
    <NotificationContext.Provider value={{ releases, versions: INITIAL_VERSIONS, markReleaseSeen, markAllRead, unheard }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}