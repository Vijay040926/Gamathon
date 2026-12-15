# GHOST WARD

Nava-Nagara, 2029. Direct three ambulance crews through five 90-second shifts. SUTRA-9 undervalues Ward 14. Rescue at least 80% of the callers in each district and keep at least one heart until the clock runs out. Only hospital deliveries count as saves. Safe VIP passengers consume crew time but never cost a heart.

## How to run offline on Windows

Open PowerShell in the project root. This checkout needs its prepared Python 3.13 environment at `backend\.venv`, both pairs of OpenVINO XML and BIN files in `backend\models`, and `backend\data\city_sector.json`. Building requires the installed Node.js dependencies in `frontend\node_modules`. No installation or training runs during the demo.

### Production demo with OpenVINO

If `frontend\dist` is present and up to date, run this one command.

```powershell
backend\.venv\Scripts\python.exe -B demo.py
```

Wait for Uvicorn to finish compiling the available devices and report startup complete. Open [the game](http://127.0.0.1:8000/) in a local browser. The launcher serves the production build and the local API routes from the same loopback origin. Keep PowerShell open. Use Ctrl+C to stop the server before starting another instance on port 8000.

After changing the frontend or rebuilding model files, regenerate the production build first.

```powershell
Set-Location frontend
npm run build
Set-Location ..
```

The build includes the city and FP32 constants in a lazy local fallback bundle. Only the build step needs Node.js. Use the root launcher for judging. It serves the files under `frontend\dist` and never starts the Vite development server.

### Static demo without OpenVINO

```powershell
backend\.venv\Scripts\python.exe -B demo.py --static
```

Open [the static demo](http://127.0.0.1:4173/). This mode needs FastAPI and Uvicorn for file serving only. It skips backend imports, redirects to `?static=1` and makes no simulation requests. Alternatively, while the normal launcher is running, open [the forced fallback](http://127.0.0.1:8000/?static=1). Both modes show the fallback badge and suppress hardware readings.

### Five-line demo script

1. Press START, select Tutorial, then open The Blind Spot and hold X to see Ward 14 disappear from the model's priorities.
2. Drag a crew through two single rings. In The Broken Flyover, split the critical pair and watch the bridge reopen.
3. In Hospital Grid Blackout, follow the ER countdown. In The Cloudburst, use 2 for Amphibious Tires as water rises.
4. In Full City Lockdown, cover both sides before the gates close. Hold a threatened crew to stop a takeover.
5. Pause Ghost Replay and drag the divider. Review lost callers in the Ledger and print the signed audit after five wins.

### Controls and scoring

Tap a crew and then a call, or drag between them. Double rings need both seats. The countdown and hearts are separate end conditions. P pauses, M mutes, R retries and F refits the map. The mouse wheel and pinch zoom around the pointer. A loss in one district cannot be offset with saves in the other. The grade starts with the lowest district percentage and considers crew outcomes. Points and streaks are cosmetic.

A replay percentage is the number delivered divided by the number of scored calls spawned so far on that side. A double dash means no call in that district has resolved yet. The static fallback has no hardware measurements. In the OpenVINO demo, the device and inference times come from local responses. Speedup divides FP32 milliseconds by INT8 milliseconds when both are available.

### Verification

Run from the project root with the prepared dependencies. The balance run takes longer because it plays 30 seeds per shift and bot.

```powershell
Set-Location frontend
npm.cmd run build
npm.cmd run lint
node --test src/arcade/*.test.mjs tests/campaign.mjs tests/interventions.mjs tests/live.mjs tests/offline.mjs tests/policy.mjs tests/replay.mjs tests/voxel.mjs
node src/arcade/run.mjs
Set-Location ..
```

In Airplane Mode, open the static demo and inspect the browser Network panel while playing. Only loopback resources should appear. The static mode skips API requests. See [viewport captures](docs/screenshots/) and [visual testing notes](frontend/src/arcade/visual-checks.md).
