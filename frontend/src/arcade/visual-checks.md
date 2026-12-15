# Repeatable local captures

Run npm run preview in frontend after building. Use Edge or Chrome at 1440 × 900, 100% zoom, device scale 1. Open /dev/visual?still=10 and wait for the recorded seed to reach the two-second pause. Select High. The weather field accepts seconds. In DevTools, select the .world element and use Capture node screenshot. Save to docs/screenshots/ as lighting-off.png and lighting-on.png. Repeat for rain, splashes, ripples and lightning, changing only the relevant checkbox group. Use the same time on each side. Use /dev/visual without still for interactive drag and zoom comparisons.

For camera-off.png and camera-on.png use the same zoom and record a DevTools filmstrip while pressing F with cameraChoreo disabled and enabled. Save frames 60 ms after refit in docs/screenshots/. For lightning, freeze at the first visible pulse before toggling skylineLightning. For rain use the rainLayers toggle, for splashes splashRings, and for water ripples. Lighting groups wetLight, lightbarBloom, windowGlow and metroPulse.

The table averages CPU draw submission since the last control change. It excludes GPU execution. The shared light layer includes clearing and final compositing. Ripples includes drawing spray. Lightning includes frames between flashes.

For a live performance sample reload /dev/visual for each run, select a tier and wait for the FPS counter to stabilize. Record both frame interval and CPU submission time. Repeat in the Performance panel with 4x CPU slowdown. The HUD, first-shift hand and replay divider require their corresponding gameplay screens; they do not appear over the plain lab map.

At 1280x720, 1920x1080 and 390x844 inspect Title, menu, play, pause, replay (10%, 50%, 90%), ledger, verdict and signed card. Capture each viewport to docs/screenshots/<screen>-<width>x<height>. Check all four edges of the canvas, touch targets, text clipping, drawer scroll, sticky actions and accessible button names. Check both portrait and landscape after a live resize.
