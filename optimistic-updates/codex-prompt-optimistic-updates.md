Apply the attached patch `optimistic-updates.patch` to branch `codex/manager-design-preview` (it was made on 379d93b and also applies cleanly on top of the Arabic invite-text change), run the tests, and push.

What it does:

1. New `public/optimistic-save.js` (registered in `server.mjs` files map):
   - `sendWithRetry(url, options, {timeout})`: sends a save, quietly retries up to 3 times (about 1 s, 2.5 s, 5 s; waits for the connection to come back when offline) on network errors and 408/425/429/5xx. Every attempt carries the same `X-Dawamkom-Save-Id`. A small "جارٍ الحفظ…" pill appears only if a save takes longer than 1.5 s.
   - `showSaveFailure(message, retry)`: small corner notice with "إعادة المحاولة" (only when retrying can help) and a close button.
   - `optimisticAction({apply, send, onSaved})` for pages without a shared state object.
2. `server.mjs`: `replaySavedReply` in the serialized request queue. If a POST arrives with a save id that already finished (same path and cookies, last 10 minutes, under 500), the stored reply is sent again with `X-Dawamkom-Replayed: 1` instead of applying the change twice. Capped at 300 replies / 64 MB.
3. `public/app.js`:
   - `save(action, body, {optimistic, confirmed})`: `optimistic(state)` returns the next state, drawn at once. The save goes out in the background (one after another, in order). Server replies become the confirmed base and any still-waiting changes are drawn on top (`acceptServerState`, also used by the background refreshes). If every retry fails, the screen goes back to the confirmed data and the retry notice appears. `confirmed` is the success toast, shown only after the server confirms.
   - Instant now: request-type switches, notification/message switches, official-holiday switch, punch-from-anywhere, period-per-branch checkbox, time format, company name, document rename/expiry/delete, job title and role delete, job title assignment, direct manager assignment, work period delete, branch and attendance-location delete, employee delete, follow-up ticket delete/receive/bulk assign, removing a manual schedule entry.
   - Deliberately still server-confirmed (now with quiet retries only): punch in/out (offline queue, no Undo), request approve/reject (notifies people; already has decision keys), payroll, leave-balance adjustments, new employee/company/invitations/activation links, issued reports, role permissions, approval chains, new periods/schedules.
4. `public/recruitment.js`: writes retried quietly; `updateNow` makes campaign delete, stage reorder, remove candidates and criterion delete instant; writes are queued with the latest confirmed version.
5. `public/employee.js` (staff app): all non-punch writes use quiet retries; "استلام" on an assigned task shows "قيد التنفيذ" instantly.
6. `public/workspaces.js`, `team-boards.js`, `wallet-accounts.js`: saves retried quietly; personal task tick is instant.
7. `tests/save-retry-replay.test.mjs`: replay HTTP test (same save id saved once, different id processed normally) and retry tests (same id on every attempt, no retry on 4xx, 1+3 attempts then stop).

Tested: full suite 500 tests, the same 5 failures as untouched 379d93b (follow-up assignment filters, native card image, native bundle shift rules, approved late arrival, workspace timeout) and the 2 new tests pass. Local browser with fictional data, Arabic, 1366x768: with a 2.5 s server delay switches flip in about 60 ms and save; with the connection cut, 4 attempts, then the switch goes back and the retry notice appears after about 9 s, and Retry saves it; job title delete disappears in about 100 ms; a period delete against a failing server comes back after the retries. No production data touched.
