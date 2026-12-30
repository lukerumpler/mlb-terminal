# Daily Morning Refresh — 2026-08-26

## Retained schedule

The project uses the owner-managed Heartbeat job named `daily-savant-morning-refresh`. It runs at `0 0 9 * * *` in UTC every day and posts to `/api/scheduled/refresh-savant`. This is 3:00 AM Mountain Daylight Time during the summer and 2:00 AM Mountain Standard Time during the winter.

The callback accepts only authenticated scheduled calls. It invokes the existing `warmSavantCache("2026")` operation, which is already covered by daily-cache request limits. The refresh therefore does not bypass the once-per-UTC-day provider policy or fabricate any player, team, or Statcast value.

## Verification and current limitation

A direct unauthenticated `POST` to the deployed callback returns `403` rather than `404`, proving that the route exists and rejects callers before it can contact a provider. The callback is also explicitly registered in `server/app.ts`, and focused route/handler coverage passes for cron-only rejection, one trusted warm-up, and retryable provider failures.

On August 27, after the scheduled 09:00 UTC window had passed, the Heartbeat control plane still reported **zero runs** for `SdifLoc7Gigxc5Kj3Ff9Rt` and retained the past `next_execution_at` timestamp. The same stale time was visible on the separate uptime and telemetry-cleanup jobs, while the public SKIP application itself returned HTTP 200. This evidence points to stale or delayed scheduler control-plane state, not an absent public route or a code-level callback failure.

As a non-duplicating repair attempt, the existing Savant task was updated with its verified callback path/method, then paused and immediately resumed. It retained the same task UID, `0 0 9 * * *` UTC cadence, and enabled state. A later safe retry showed that its `next_execution_at` advanced to August 28 at 09:00 UTC, but `manus-heartbeat logs` still returned zero callback runs. This proves that the schedule definition is progressing in the control plane, but it does **not** prove that the deployed callback executed successfully. No second Savant schedule was created and no provider request was forced.

The job should remain enabled as the sole daily warm-up. If the control-plane record does not advance on its next daily window, the remaining issue needs platform-side investigation through [Manus Help](https://help.manus.im); changing application code or repeatedly creating jobs would not be evidence-based.
