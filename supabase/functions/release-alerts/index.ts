// Supabase Edge Function: release-alerts
// Deploy with: supabase functions deploy release-alerts
// Schedule with: supabase functions schedule release-alerts --cron "0 */6 * * *"
//
// Required secrets (set in Supabase dashboard):
//   VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
// This function reads followed-artist data from the same cloud-sync store
// (library_get per sync code) and sends one digest push per artist per day.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

serve(async (_req) => {
  // TODO: implement full pipeline:
  // 1. List sync codes / users that have pushSubscription stored.
  // 2. For each, read follows + mutedArtists.
  // 3. Check catalog for new releases by followed artists (reuse ChaosBit catalog).
  // 4. Enforce one alert per artist per day + daily digest.
  // 5. Send web push via web-push with VAPID keys.
  // 6. Store lastAlertedAt per artist per user.
  return new Response(JSON.stringify({ ok: true, note: "scaffold" }), {
    headers: { "Content-Type": "application/json" },
  });
});
}