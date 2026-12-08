# STACK.md — Technical Stack Decisions (Android Music Player)

## Core Stack

- **Language:** Kotlin 2.x
- **UI:** Jetpack Compose + Material 3 (Material You, dynamic color)
- **Playback:** AndroidX Media3 ExoPlayer 1.11 (MediaSession, MediaStyle notification)
- **Networking:** Ktor with OkHttp engine
- **Serialization:** kotlinx.serialization (JSON)
- **Local DB:** Room (tracks, playlists, history, downloads metadata)
- **Settings:** DataStore Preferences (user settings, equalizer gains, sleep timer)
- **DI:** Koin (modules per layer)
- **Async:** Kotlin Coroutines + StateFlow (UI state, playback state)
- **Images:** Coil (artwork loading/caching)
- **Background work:** WorkManager (offline downloads, periodic sync)

## Module Map (Clean Architecture)

Dependency rule: UI → Domain ← Data; Domain depends on nothing.

- **app** — Android entry point, Compose screens, navigation, theme; depends on core:domain, core:data, core:player, core:network.
- **core:common** — shared constants, models, utilities; depends on nothing (leaf module).
- **core:domain** — use cases, repository interfaces, domain models; depends on core:common only.
- **core:data** — repository implementations, Room database, DataStore, caching; depends on core:domain and core:common.
- **core:player** — Media3 ExoPlayer service, queue manager, notification; depends on core:domain and core:common.
- **core:network** — InnerTube client, stream resolver, API DTOs/mappers; depends on core:domain and core:common.

## Dependency Direction (one line per module)

- `app` → `core:domain`, `core:data`, `core:player`, `core:network` (presentation assembles all layers).
- `core:data` → `core:domain` (implements repository interfaces) + `core:common`.
- `core:player` → `core:domain` (consumes track/queue contracts) + `core:common`.
- `core:network` → `core:domain` (maps to domain models) + `core:common`.
- `core:domain` → `core:common` only (use cases + repository interfaces; no framework deps).
- `core:common` → (none) (pure Kotlin, no Android/framework dependencies).

## Notes

- Official APIs only; no reverse-engineered stream extraction or ad blocking.
- Background playback runs in a foreground MediaSessionService with a MediaStyle notification.
- Downloads are scheduled via WorkManager and stored via Room + on-disk files.
- Equalizer gains and sleep timer persist in DataStore Preferences.
- InnerTube client lives in `core:network` and feeds the stream resolver used by `core:player`.
