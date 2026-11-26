# Tareq AR — Test Report

Date: 2026-11-26

## Automated checks passed

| Check | Result | Evidence |
|---|---|---|
| JavaScript syntax: `js/app.js` | PASS | `node --check js/app.js` |
| JavaScript syntax: `js/config.js` | PASS | `node --check js/config.js` |
| Apps Script syntax | PASS | `node --check < google-apps-script/Code.gs` |
| HTML parse | PASS | Python `HTMLParser` parsed `index.html` without exceptions |
| Required local assets | PASS | `tareq.mind` (393,946 bytes) and `tareq-original.jpg` (84,036 bytes) exist |
| Local static-server smoke test | PASS | `index.html`, target file, and character image returned HTTP 200 |
| Apps Script save logic (mocked Google services) | PASS | New row, duplicate-ID idempotency, and formula-prefix mitigation tests |
| Legacy opaque submission | PASS | Client uses JSONP callback response; no `mode: no-cors` remains |
| Audio/speech synthesis | PASS | No audio playback or speech synthesis code is present |

## Not tested in this environment

| Test | Status | Required test environment |
|---|---|---|
| Real camera permission prompt and live video | NOT RUN | Physical Android/iPhone/Edge device over HTTPS |
| Rear camera actually selected | NOT RUN | Physical device; inspect diagnostic `facingMode` |
| WebGL rendering and shader compilation | NOT RUN | Target mobile browsers/devices |
| MindAR `.mind` binary decode and tracking | NOT RUN | Browser runtime with camera and printed target |
| `targetFound` / `targetLost` on actual poster | NOT RUN | Final printed A3 poster |
| Camera released after closing/backgrounding | NOT RUN | Physical device camera indicator and browser test |
| Actual Google Sheet authorization/deployment | NOT RUN | Owner's Google account |
| Real visitor row end-to-end | NOT RUN | Deployed Apps Script + configured site |
| GitHub Pages production deployment | NOT RUN | Repository owner access |

## Known release blockers / manual actions

1. Configure and deploy Apps Script as described in `GOOGLE-SHEETS-SETUP.md` and set `submitUrl` in `js/config.js`.
2. Upload the updated files to the existing GitHub repository; this workspace cannot push to the account.
3. Confirm the `.mind` target was compiled from the exact final A3 poster. Recompile only if the print design differs or its provenance is unknown.
4. Complete the physical-device tests listed above before exhibition use.
