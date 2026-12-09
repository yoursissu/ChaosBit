# Playback failover simulation

Date: 2026-12-09. Verified with mock instances served by the dev server
(`/mock/piped-dead`, `/mock/piped-blocked`, `/mock/piped-ok`,
`/mock/inv-dead`, `/mock/inv-blocked`, `/mock/inv-ok`). Bundled real Piped
instances were emptied for the run so only the mock instances were exercised.

## Scenario results

| Scenario | Expected | Actual | Source of success |
|---|---|---|---|
| failover-success | Piped ok instance | Success | piped (mock/piped-ok) |
| all-blocked | BLOCKED error | `YouTube is blocking the song servers right now — try again in a while` | none |
| all-unreachable | UNREACHABLE error | `Song servers are unreachable — check your connection and tap Retry` | none |
| failover-to-invidious | Invidious ok instance | Success | invidious (mock/inv-ok) |

## Failed tap diagnostics

### all-blocked
- search `mock/piped-blocked` → 403, `LOGIN_REQUIRED` (cooldown set)
- invidious-search `mock/inv-blocked` → 403, `LOGIN_REQUIRED` (cooldown set)
- Result: `BLOCKED` classification → honest blocked message.

### all-unreachable
- search `mock/piped-dead` → 503, `Service unreachable` (cooldown set)
- invidious-search `mock/inv-dead` → 503, `Service unreachable` (cooldown set)
- Result: `UNREACHABLE` classification → honest unreachable message.

## Successful tap diagnostics

### failover-success (Piped)
- search `mock/piped-blocked` → 403, `LOGIN_REQUIRED` (failed)
- search `mock/piped-ok` → 200 (video id `dQw4w9WgXcQ`)
- streams `mock/piped-ok` → 200 (duration 213s, validated stream URL)
- Health: blocked instance in cooldown; ok instance healthy with lastGood set.

### failover-to-invidious
- search `mock/piped-dead` → 503, `Service unreachable` (failed, cooldown)
- search `mock/piped-blocked` → 403, `LOGIN_REQUIRED` (failed, cooldown)
- invidious-search `mock/inv-ok` → 200 (video id `dQw4w9WgXcQ`)
- streams stage: piped instances in cooldown skipped; inv-ok streams → 200 (validated)
- Result source: `invidious`.

## Notes
- Stream URL validation (HEAD/GET with CORS) passed for the mock audio endpoint.
- Full-song duration validation passed (213s returned vs 213s expected).
- Retry path clears both stream cache and instance health (`clearStreamCache` + `clearInstanceHealth`), as implemented in `src/state/store.tsx`.
- `npm run build` and `npx cap sync` were run after reverting the temporary test harness and passed.