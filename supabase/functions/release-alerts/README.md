# release-alerts

Supabase Edge Function for ChaosBit push alerts.

Deploy:
1. Install Supabase CLI.
2. `supabase functions deploy release-alerts`
3. Set secrets in the Supabase dashboard.
4. Schedule: `supabase functions schedule release-alerts --cron "0 */6 * * *"`

Until deployed, the app toggle reports push as unavailable and "What's New" remains the source of truth.
