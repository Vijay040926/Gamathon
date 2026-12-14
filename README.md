# GHOST WARD

Nava-Nagara, 2029 / 04:00 AM. You have three ambulance crews and a dispatch policy that undervalues emergencies in poorly mapped streets. Watch the first dispatch, patch the policy and compare both outcomes before handover.

## Live storm

Each wave lasts 75 seconds. Tap eastern calls, drag beacons onto roads and drag chips into slots. Hold Space or X to inspect dispatch priority, press P for pause and Sandbox, M for sound and R to retry. Lock resolves the current plan early. The bars show the latest projected final coverage.

Live re-planning re-simulates from t=0 and resumes at the current tick, blending ambulance positions for one second. Actions within 250 ms share a request. The API gives all incidents at start, service completion ticks and one shared deadline. Radio alerts accelerate as the storm progresses. A lost life in this simulation means one missed call. Evidence does not count as a rescue. Static mode queues edits until lock or timeout and has no hardware telemetry.

## How to run offline on Windows

Open PowerShell in the project root. This checkout needs its prepared Python 3.13 environment at `backend\.venv`, both pairs of OpenVINO XML and BIN files in `backend\models`, and `backend\data\city_sector.json`. Building requires the installed Node.js dependencies in `frontend\node_modules`. No installation or training runs during the demo.

### Production demo with OpenVINO

If `frontend\dist` is present and up to date, run this one command.

```powershell
backend\.venv\Scripts\python.exe -B demo.py
```

Wait for Uvicorn to finish compiling the available devices and report startup complete. Open [the game](http://127.0.0.1:8000/) in a local browser. The launcher serves the production build and the three API routes from the same loopback origin. Keep PowerShell open. Use Ctrl+C to stop the server before starting another instance on port 8000.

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

### Controls

- **BEGIN AUDIT** enables procedural sound. If Web Audio is unavailable, play continues silently.
- **M** toggles sound. **R** restarts the current act. **Tab** opens or closes hardware details. Choose a device and precision before locking.
- Drag up to three pins into Ward 14. Drag off the map to remove. Turn GIS trust down to dampen the influence of missing reports. The lever reserves zero, one or two units for highway calls. Lock before the six-minute deadline or the current settings are submitted automatically.
- During Ghost Replay, press **P** to pause or resume. Drag the timeline to seek. The left and right views use the same tick and weather seed. The FPS display measures rendered animation callbacks over approximately one second.
- Reach at least 70% coverage in both zones to advance. After Act III, choose **True ending**. The OS reduced-motion preference disables shake, camera push and pin bounce and softens flashes.

### What the numbers mean

- The telemetry badge uses two local simulation requests with identical seed, cards, policy and device. Each latency is the actual patched `inference_ms` for its precision. The ratio is FP32 time divided by INT8 time. Values below 1 mean INT8 was slower on this pair of runs. Single samples are sensitive to noise. The selected precision determines gameplay.
- **OFFLINE OK** follows the browser's `navigator.onLine` flag. **LOCAL ONLY** means the browser reports connectivity. Neither mode requires an internet service. The production page restricts browser connections to its own origin.
- The 98.4% figure is the fictional launch claim. HUD grid accuracy compares model risk to true risk. The verdict compares patched dispatch priority to true risk. Both use the returned 32 × 32 grids at a 0.60 threshold. A policy patch does not retrain the network.
- Each timed-out call counts as one simulated loss. There is no mortality data. The API supplies missed calls and a shared tick budget, so losses register at the deadline. Served counts advance at the recorded service completion ticks.

### Verification

With the production build in place, run these commands from the project root. The last command requires the OpenVINO demo to be running in another terminal.

```powershell
Set-Location frontend
npm run lint
node tests/offline.mjs
node tests/replay.mjs
node tests/game.mjs
node tests/game.mjs --live
```

For a browser check, enable Windows Airplane Mode, open DevTools → Network, enable Preserve log, clear the log and reload. Play all three acts through the ending. Check that every HTTP request uses the local demo origin. Repeat in static mode, which should have no API requests. Check the Console and watch the split-screen FPS counter while playing, pausing and seeking. The asset scan does not measure browser traffic or rendering performance.


Live re-planning re-simulates from t=0 and resumes at the current tick, blending ambulance positions over one second. Offline actions are batched into the static simulator with no inference telemetry.
