import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Search, UserRound } from "lucide-react";
import { useApp } from "./state/store";
import { Onboarding } from "./components/Onboarding";
import { muteArtist } from "./lib/push";
import { NotificationsProvider } from "./state/notifications";
import { UpdateProvider } from "./state/update";
import { Starfield } from "./components/Starfield";
import { MobileNav, Sidebar } from "./components/Sidebar";

import { PlayerBar } from "./components/PlayerBar";
import { NowPlaying } from "./components/NowPlaying";
import { QueuePanel } from "./components/QueuePanel";
import { Equalizer } from "./components/Equalizer";
import { LogoMark } from "./components/Logo";
import { AccountMenu } from "./components/AccountMenu";
import { ProfileDropdown } from "./components/ProfileDropdown";
import { ProfileSettings } from "./components/ProfileSettings";
import { Notifications } from "./components/Notifications";
import { Explore, Home } from "./views/Home";
import { SearchView } from "./views/Search";
import { LibraryView, LikedView, PlaylistView } from "./views/Library";
import { AlbumView } from "./views/Collection";
import { ArtistView } from "./views/ArtistPage";
import { DownloadsView } from "./views/Downloads";
import { SpotifyView } from "./views/SpotifyView";
import { YouTubeView } from "./views/YouTubeView";
import { StatsView } from "./views/Stats";
import { SettingsView } from "./views/SettingsView";
import { DuplicatesView } from "./views/Duplicates";
import { StreamHealthView } from "./views/StreamHealthView";
import { RoomView } from "./views/RoomView";
import { AboutView } from "./views/AboutView";
import { NotificationsView } from "./views/NotificationsView";
import { UpdatePopup } from "./components/UpdatePopup";
import { BackgroundPrompt } from "./components/BackgroundPrompt";

const TITLES: Record<string, string> = {
  home: "Listen Now",
  search: "Search",
  explore: "Explore",
  library: "Library",
  liked: "Liked Songs",
  playlist: "Playlist",
  album: "Album",
  artist: "Artist",
  downloads: "Downloaded",
  stats: "Listening Stats",
  spotify: "Spotify",
  youtube: "YouTube Music",
  settings: "Settings",
  "stream-health": "Stream Health",
  about: "About Us",
  notifications: "All Notifications",
};

function TopBar() {
  const { view, navDepth, goBack, navigate, account } = useApp();
  const [term, setTerm] = useState("");
  // Always closed on launch. Only the header controls below ever open it.
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(false);
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", up);
    };
  }, []);
  const viewKey = `${view.type}-${view.id ?? view.query ?? ""}`;
  const lastViewKey = useRef(viewKey);

  useEffect(() => setTerm(""), [view.type, view.id]);

  // Never show a broken image: hide any <img> that fails to load.
  useEffect(() => {
    const onError = (e: Event) => {
      const target = e.target as HTMLImageElement | null;
      if (target && target.tagName === "IMG") target.style.display = "none";
    };
    document.addEventListener("error", onError, true);
    return () => document.removeEventListener("error", onError, true);
  }, []);

  // A new screen closes the menu. Nothing else opens it.
  useEffect(() => {
    if (lastViewKey.current === viewKey) return;
    lastViewKey.current = viewKey;
    setMenuOpen(false);
    setProfileOpen(false);
    setProfileSettingsOpen(false);
  }, [viewKey]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = term.trim();
    if (q) navigate({ type: "search", query: q, title: q });
  };

  return (
    <>
      {menuOpen && <button className="menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <header className={`topbar ${menuOpen ? "menu-open" : ""} ${view.type === "home" ? "topbar-home" : ""}`}>
      <span className="topbar-logo">
        <LogoMark size={22} />
      </span>
      <button
        className="topbar-brand-btn"
        onClick={() => setMenuOpen((open) => !open)}
        aria-expanded={menuOpen}
        aria-label="ChaosBit menu"
      >
        <span className="topbar-brand">
          Chaos<em className="brand-sticker">Bit</em>
        </span>
        <ChevronDown size={16} className={`brand-chev ${menuOpen ? "open" : ""}`} />
      </button>
      <button
        className="nav-arrow"
        onClick={goBack}
        disabled={navDepth <= 1}
        aria-label="Back"
        title="Back"
      >
        <ArrowLeft size={17} />
      </button>

      <span className="topbar-title">{view.title ?? TITLES[view.type] ?? "ChaosBit"}</span>

      <div className="topbar-right">
        <form className="topbar-search" onSubmit={submit} role="search">
          <Search size={15} />
          <input
            ref={inputRef}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search"
            aria-label="Search catalog"
          />
        </form>
        <button className="topbar-search-btn" onClick={() => navigate({ type: "search" })} aria-label="Search">
          <Search size={17} />
        </button>
        {!online && (
          <span className="pill-btn ghost offline-pill" title="You're offline — playing downloaded music">
            You're offline — playing downloaded music
          </span>
        )}
        <Notifications />
        <button
          className="account-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setProfileOpen((open) => !open)}
          aria-expanded={profileOpen}
          aria-label={account ? `Account menu — signed in as ${account.name}` : "Account menu"}
          title={account ? account.name : "Account menu"}
        >
          {account?.avatar ? (
            <img src={account.avatar} alt="" referrerPolicy="no-referrer" />
          ) : account ? (
            <span>{account.name.slice(0, 1).toUpperCase()}</span>
          ) : (
            <UserRound size={16} />
          )}
        </button>
      </div>
      </header>
      <AccountMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
      <ProfileDropdown
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        onProfileSettings={() => setProfileSettingsOpen(true)}
      />
      <ProfileSettings open={profileSettingsOpen} onClose={() => setProfileSettingsOpen(false)} />
    </>
  );
}

export default function App() {
  const { view, toasts, importFiles, currentTrack } = useApp();
  const [showOnboarding, setShowOnboarding] = useState(() => {
    try { return localStorage.getItem("chaosbit:onboarded:v1") !== "1"; } catch { return true; }
  });
  useEffect(() => {
    const handler = () => setShowOnboarding(true);
    window.addEventListener("chaosbit:replay-onboarding", handler);
    return () => window.removeEventListener("chaosbit:replay-onboarding", handler);
  }, []);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "mute-artist" && event.data.artist) {
        muteArtist(String(event.data.artist));
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, []);

  const renderView = () => {
    switch (view.type) {
      case "home":
        return <Home />;
      case "search":
        return <SearchView />;
      case "explore":
        return <Explore />;
      case "library":
        return <LibraryView />;
      case "liked":
        return <LikedView />;
      case "playlist":
        return <PlaylistView id={view.id ?? ""} />;
      case "album":
        return <AlbumView id={view.id ?? ""} title={view.title} />;
      case "artist":
        return <ArtistView id={view.id} query={view.query ?? view.title ?? ""} title={view.title} />;
      case "downloads":
        return <DownloadsView />;
      case "stats":
        return <StatsView />;
      case "room":
        return <RoomView />;
      case "settings":
        return <SettingsView />;
      case "duplicates":
        return <DuplicatesView />;
      case "stream-health":
        return <StreamHealthView />;
      case "about":
        return <AboutView />;
      case "notifications":
        return <NotificationsView />;
      case "spotify":
        return <SpotifyView />;
      case "youtube":
        return <YouTubeView />;
      default:
        return <Home />;
    }
  };

  return (
    <NotificationsProvider>
    <UpdateProvider>
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          importFiles(e.dataTransfer.files);
        }
      }}
    >
      <Starfield />
      <div className="app-shell">
        <Sidebar />
        <main className="main">
          {view.type !== "artist" && <TopBar />}
          <div
            className={view.type === "artist" ? "view-scroll artist-scroll" : "view-scroll"}
            key={`${view.type}-${view.id ?? view.query ?? ""}`}
          >
            {renderView()}
          </div>
        </main>
      </div>

      <PlayerBar />
      <MobileNav />
      <NowPlaying />
      <QueuePanel />
      <Equalizer />
      <UpdatePopup />
      <BackgroundPrompt />
      {showOnboarding && <Onboarding onComplete={() => setShowOnboarding(false)} />}

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            {t.message}
          </div>
        ))}
      </div>
      <div className="sr-only" aria-live="polite">
        {currentTrack ? `Now playing: ${currentTrack.title} by ${currentTrack.artist}` : ""}
      </div>
    </div>
    </UpdateProvider>
    </NotificationsProvider>
  );
}
