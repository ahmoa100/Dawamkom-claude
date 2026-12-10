# محاكي البصمة — Dawamkom punch simulator

Runs hundreds of punch situations against a **private local copy** of the Dawamkom
server with a fake company (1 manager, 30 fake staff, 5 shift types). Never touches the
live site or its data; all names are made up.

```
node simulator/run.mjs <path-to-dawamkom-code> [output-folder] [scenario ids...]
```

- `scenarios.mjs` – 57 targeted cases (location/GPS accuracy, time windows, night and
  split shifts, offline queued punches, phone clock, crowds, corrections, accounts).
- `month.mjs` – one whole month, 30 staff, random real-life behaviour (~2,150 punches),
  checks rules that must always hold (no 5xx, no duplicate punches, sane hours).
- Output: `results.json` and `report.html` (Arabic).

The server clock is replaced through `lib/clock.mjs` (loaded with `--import`), so a full
month runs in about 3 minutes. Needs Node 24.
