# GHOST WARD — Game Concept, Narrative & Mechanics

## 1. Core Premise & Story
- **Setting:** Nava-Nagara, India — 2029, 04:00 AM (two hours before sunrise handover).
- **Conflict:** The Municipal Corporation is about to hand permanent emergency dispatch (ambulances and flood rescue) to **SUTRA-9**, a civic AI claiming 98.4% accuracy.
- **The Blind Spot:** Next to the gleaming Outer Ring Tech Corridor lies **Ward 14 ("The Ghost Ward")**—a dense, low-lying informal neighborhood of 42,000 workers whose narrow lanes were omitted from formal municipal GIS tax maps.
- **Player Role:** You do **not** play the AI. You are the **Red-Team Auditor** hired to break SUTRA-9 before the 06:00 AM launch, expose its hidden data bias, and patch its dispatch policy without starving the rest of the city.

## 2. Gameplay Loop (Zero-Sum Tactical Puzzle)
1. **Deploy Chaos Cards:** Drop real Indian urban disasters onto a deterministic 128x128 city grid (*Monsoon Cloudburst*, *Unmapped Alleyway*, *Festival Crowd Blockade*, *Substation Overload*).
2. **Observe the Live OpenVINO Failure:** SUTRA-9's 2D Spatial ConvNet predicts a risk heatmap on-device. Because its training data under-weighted sparse-GIS zones, it dispatches the city's **fixed fleet of 3 ambulances** to the Tech Corridor while leaving Ward 14 uncovered.
3. **Apply a Policy Patch (Zero-Sum Constraint):** Freeze the run and tune on-device routing constraints (Unmapped-Zone Priority Floor, GIS-Weight Dampener, Critical-Care Equity Cap). Because you only have **3 ambulances**, over-correcting for Ward 14 will starve real highway emergencies—the player must find the balanced policy that meets SLA coverage for **both** zones.
4. **Ghost Replay:** Re-run the exact same disaster seed and render the **old failed routes (dashed crimson)** directly underneath the **new patched routes (solid emerald)**, alongside live before/after coverage percentages and measured Intel OpenVINO latency (ms).

## 3. Visual & Audio Direction
- **Aesthetic:** Dark tactical war-room radar (`#070B14` background, glowing cyan `#00E5FF` formal corridors, amber/crimson `#FF3B5C` unmapped flood zones, emerald `#00E676` patched routes).
- **Intel Telemetry HUD (`Tab` toggle):** Shows active OpenVINO device (`CPU`/`GPU`), precision (`FP32` vs `INT8`), real measured inference latency (`ms`), and offline status.