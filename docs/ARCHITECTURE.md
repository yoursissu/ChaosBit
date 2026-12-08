# Architecture

- src/views: route-level screens (Home, Search, Library, Artist, Settings, etc.).
- src/components: reusable UI (PlayerBar, TrackList, Cards, AccountMenu, NowPlaying).
- src/lib: data/API layer (iTunes lookups, YouTube resolution, scrobbling).
- src/state/store.tsx: global app state, navigation stack, queue, playback snapshot.
- src/audio/engine.ts: playback engine (HTMLAudio + YouTube iframe), emits snapshots.
- src/types.ts: shared TypeScript types for tracks, views, settings.
- src/styles.css: global styles and responsive layout.
- android/: native Android client (InnerTube, Piped, scrobbling, widget).
- Player state flows: store actions call engine.play/pause; engine emits snapshots.
- usePlayback subscribes to engine snapshots via useSyncExternalStore.
- Notifications: toast() in store shows transient messages.
- Media session playbackState updates on play/pause changes.
- Queue management and shuffle/repeat handled in store.
- Offline downloads tracked in store and used by engine.