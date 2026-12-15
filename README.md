# GHOST WARD: The Invisible City

*Intel Game for Good 2026 — Rebuild India: Intelligent Cities*

**Bengaluru, 2045.** Monsoon flooding has cut off neighbourhoods across the city. SUTRA-9, the emergency dispatch AI, sends ambulances where it expects the most calls. Historical underreporting in Ward 14 makes severe flooding look like low demand. Can you spot the missing calls and get patients from both districts to hospital in time?

The playable build labels the simulated city **Nava-Nagara / 2029**.

## Quick start on Windows · 100% offline play

The repository includes the [production client](frontend/dist/), [city data](backend/data/) and [OpenVINO models](backend/models/). You need Python (tested with 3.11), a browser and the runtime packages below. **Playing requires neither Node.js nor an internet connection.**

From the repository root in PowerShell, prepare the environment once before disconnecting:

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Start the game from the repository root on every run:

```powershell
backend\.venv\Scripts\python.exe -B demo.py
```

Wait for startup to complete, then open [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep PowerShell open while playing. Press **Ctrl+C** to stop the server.

### If the judging PC is already offline

On a connected Windows PC with the same Python version and architecture, download the packages using the prepared environment:

```powershell
backend\.venv\Scripts\python.exe -m pip download --only-binary=:all: -r requirements.txt -d wheels
```

Copy the repository and the `wheels` folder to the judging PC. With Python installed, run these commands from the repository root:

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --no-index --find-links=wheels -r requirements.txt
backend\.venv\Scripts\python.exe -B demo.py
```

## Gameplay and controls

Start with **Tutorial**, then play the **seven-shift campaign** or choose **Endless** to see how long you can keep dispatch running. Only hospital deliveries count as rescues. Each district must meet its own coverage target.

| Action | Control |
| --- | --- |
| Dispatch a crew | Drag A1, A2 or A3 onto a call, or tap the ambulance and then the call. |
| Chain pickups | Drag through two single-ring calls. A double-ring call needs both seats. |
| Counter a SUTRA-9 hijack | Press and hold the flashing ambulance before the takeover completes. |
| Use Neural X-Ray | **Hold X** to scan through static. Release to conserve charge. |
| Navigate | Scroll or pinch to zoom. Press **F** to refit the map. |
| Manage a shift | **P** pauses, **M** toggles sound and **R** retries. |

After a shift, use **Ghost Replay** to compare your decisions with SUTRA-9 on the same calls. Drag the divider to inspect missed rescues. Complete the campaign to review and print the **Signed Equity Audit Card**.

## Intel OpenVINO architecture

[demo.py](demo.py) serves the client and FastAPI endpoints on loopback. [backend/engine.py](backend/engine.py) discovers available devices and tries to compile both **FP32** and **INT8** OpenVINO IR models on a compatible Intel GPU. If GPU compilation fails or no GPU is available, inference runs on CPU.

The model computes a **128 × 128 urban risk grid** from synthetic disaster data. The API returns pooled 32 × 32 grids for display. Policy changes adjust priorities before A* routing without retraining the model. Compare measured inference latency in milliseconds with live rendering FPS to distinguish model speed from browser performance.

Check [API health](http://127.0.0.1:8000/api/health) for the selected device. For a browser-only simulation without OpenVINO telemetry, run `backend\.venv\Scripts\python.exe -B demo.py --static` and open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Rebuilding the client

Only developers changing the frontend need Node.js. From the repository root, run `cd frontend`, `npm ci`, `npm run lint` and `npm run build`. Commit the updated `frontend/dist/` alongside the source changes so the offline launcher stays current.
