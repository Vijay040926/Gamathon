# Repeatable local captures

Run npm run preview in frontend after building. Use Edge or Chrome at 1440 × 900, 100% zoom, device scale 1. Open /dev/visual?still=10 and wait for the recorded seed to reach the two-second pause. Select High. The weather field accepts seconds. In DevTools, select the .world element and use Capture node screenshot. Save to docs/screenshots/ as lighting-off.png and lighting-on.png. Repeat for rain, splashes, ripples and lightning, changing only the relevant checkbox group. Use the same time on each side. Use /dev/visual without still for interactive drag and zoom comparisons.

For a live performance sample reload /dev/visual for each run, select a tier and wait for the FPS counter to stabilize. Record both frame interval and CPU submission time. Repeat in the Performance panel with 4x CPU slowdown. The HUD, first-shift hand and replay divider require their corresponding gameplay screens; they do not appear over the plain lab map.
