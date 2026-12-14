# GHOST WARD — Project Instructions for Codex

## Environment & Paths
- OS: Windows 11 (local folder: `C:\Users\vijay\Documents\ghost-ward`)
- Python Interpreter: ALWAYS use `backend\.venv\Scripts\python.exe` (never global `python`).
- Installed Python Packages: `torch` (CUDA available), `openvino==2026.5.1`, `nncf`, `fastapi`, `uvicorn`, `numpy`, `pydantic`.
- Frontend: Vite + React + TypeScript in `frontend/` (`lucide-react` installed).

## Architecture Rules (Strict)
1. **2D Canvas + REST Only:** Build a dark tactical 2D radar map using HTML5 `<canvas>` in React and FastAPI REST endpoints. Do NOT use Three.js, WebGL, Blender assets, or WebSockets.
2. **OpenVINO Device Compatibility:** Always query `ov.Core().available_devices` dynamically (`"GPU"` if present, else `"CPU"`). Never hardcode `"GPU"`, because development runs on an AMD Ryzen + RTX 4050 PC while final judging runs on an Intel Windows PC.
3. **Honest Engineering:** Never hardcode fake benchmark speeds or invented accuracy numbers. Always measure and display actual runtime latency (ms) and real simulation coverage percentages.
4. **Disclosed Bias & Policy Patching:** The spatial ConvNet is trained offline on synthetic disaster data with a disclosed historical reporting bias against Ward 14. In-game patching modifies an on-device routing policy layer (thresholds, unmapped-zone priority floors, equity constraints) before A* ambulance dispatch—no live PyTorch retraining during gameplay.