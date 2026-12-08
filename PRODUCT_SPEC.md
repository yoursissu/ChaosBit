# PRODUCT_SPEC.md — YouTube Music-style Android Client (v1)

## Vision

A lightweight, fast Android music client that delivers the core YouTube Music
experience — search, discovery, playback, and personal library — without the
bloat of v2 features. The app plays a full song from search to audible audio
in under 3 seconds on Wi-Fi, on Android 8.0+ (minSdk 26).

## Users

- **Primary:** Android users (8.0+) who want fast, no-friction music playback
  driven by YouTube Music's catalog, with offline support for commutes and travel.
- **Secondary:** Users with limited data who rely on offline downloads and a
  sleep timer for nighttime listening.
- **Out of scope for v1:** Power users wanting DJ Automix, group listening,
  Chromecast, widgets, or Android Auto.

## v1 Feature List

### Discovery & Browsing
- YouTube Music search (tracks, artists, albums, playlists).
- Home feed (recommendations, mixed content).
- Artist pages (bio, top tracks, albums, singles).
- Album pages (track list, release info, artwork).
- Playlist pages (official + user-created).

### Playback
- Now-playing screen (artwork, title/artist, seek bar, controls, queue access).
- Playback queue (view, reorder, remove, add-to-queue, play-next).
- Background playback with persistent media notification (play/pause/skip).
- Likes (like/unlike; liked-songs collection).
- Local playlists (create, rename, delete, add/remove tracks).
- Listening history (recently played, clearable).
- Offline downloads (download tracks for offline playback).
- Synced lyrics (time-synced line highlighting).
- 10-band equalizer (presets + manual gains).
- Sleep timer (stop after N minutes or end of current track).

### Platform
- Target Android 8.0+ (minSdk 26).
- Material 3 UI, dark/light theming, dynamic color where supported.

## v2 Roadmap

- Crossfade between tracks.
- DJ Automix (auto-mixed transitions).
- Group listening / shared sessions.
- Chromecast support.
- Home-screen widgets.
- Android Auto integration.
- Desktop companion app.
- Scrobbling (Last.fm / ListenBrainz) parity with web client.
- Multi-account / family plan handling.
- Hi-Res lossless source module (FLAC/ALAC) with fallback.

## Non-goals (v1)

- Crossfade.
- DJ Automix.
- Group listening.
- Chromecast.
- Widgets.
- Android Auto.
- Desktop app.
- Reverse-engineered stream extraction or ad blocking (official APIs only).

## Success Criteria

- App plays a song end-to-end in under 3 seconds on Wi-Fi, measured from
  tap on a search result to audible audio output.
- Search returns first results within 1 second on Wi-Fi.
- Background playback continues with notification controls when app is backgrounded.
- Offline-downloaded track plays without network.
- Equalizer and sleep timer function during playback.
- No crashes on Android 8.0–14 during core flows (search → play → queue → like).
