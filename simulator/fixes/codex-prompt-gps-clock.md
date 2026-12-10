Fix two punch rules that reject real staff. Work on top of the current server line (branch codex/manager-design-preview, tested at cad878c). Do not change anything else.

1. Weak GPS indoors (location accuracy rule)
Today a punch is accepted only if (distance from the site centre + reported GPS accuracy) <= site radius. Inside buildings phones commonly report 40–80 m accuracy, so a person standing inside a 100 m area is rejected with "Location accuracy is too low". With a 30 m radius and normal 35 m accuracy nobody can ever punch.
New rule: accept when the reported point is within the site radius AND the reported accuracy is no worse than max(100 m, site radius). Keep rejecting points outside the radius ("You are outside the approved workplace area.") and readings vaguer than that limit (keep the existing "Location accuracy is too low…" message).
Apply the same rule in all three places so the phone pre-check and the server agree:
- server.mjs verifyPunchLocation (add `const punchAccuracyLimit = site => Math.max(100, site.radius);` and use `nearby.find(({site}) => accuracy <= punchAccuracyLimit(site))`)
- public/punch-feedback.js punchPositionError: `if (metres <= site.radius && coords.accuracy <= Math.max(100, site.radius)) return null;`
- dawamkom-ios/offline-punch-feedback.js (same line; this file must stay identical to public/punch-feedback.js)

2. Phone clock slightly fast (buffered / offline punches)
In handleRequest, buffered punches are rejected with "Use an attendance correction for this punch." when capturedAt > server time + 5 s. A phone clock that is 30 s fast loses an offline punch.
New rule: if capturedAt is ahead of server receive time by up to 2 minutes, treat it as the server receive time (`at`); still reject anything more than 2 minutes in the future. Keep the 24-hour age limit and the ordering check, and run them on the adjusted time:
  const id=body.punchId;
  const capturedAt=Number.isSafeInteger(body.capturedAt)&&body.capturedAt>at&&body.capturedAt<=at+120000?at:body.capturedAt;
  … and change `capturedAt>at+5000` to `capturedAt>at`.
Do not change deliveryPayload (it must keep the original body.capturedAt for idempotent replays).

Tests
- tests/punch-audit-web.test.mjs, "each preflight exit…": the accuracy case uses accuracy 100 at the centre of a 50 m site, which is now allowed; change it to 101.
- tests/approved-stack-http.test.mjs, "HTTP previous-day buffered attendance…": the future-time case uses Date.now()+60000, which is now allowed; change it to Date.now()+180000.
- Add a unit test for punchPositionError: radius 100 → 60 m away with accuracy 50 accepted; centre with accuracy 100 accepted; accuracy 101 rejected; 101 m away rejected; radius 30 with accuracy 35 at centre accepted; radius 300, 250 m away, accuracy 250 accepted.
- Add an HTTP check that a buffered punch 60 s in the future is accepted and saved with the server receive time (not the future time), and one 3 minutes ahead is rejected.
Run the full suite. Before this change the same branch already has 3 unrelated failures (follow-up assignment filters; native bundle shift rules; approved late arrival after checkout). After it, only those 3 should fail.

Reference: a working patch of exactly these changes is attached as gps-clock-fix.patch. A punch simulator (58 scenarios plus a 31-day, 30-staff run) passed all location and clock cases with it.
Do not deploy until the owner approves.
