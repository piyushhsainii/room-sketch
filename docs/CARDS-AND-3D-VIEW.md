# Project card and 3D-only view fixes — 7 December 2026

Recent Activity now uses equal grid tracks and equal-height rows. Project cards stretch to their track, reserve the same AI-status slot, and pin a two-column action row at the bottom. Description lengths, missing AI status, and Community button state no longer change card/action alignment. Community labels stay stable during hover and truncate on narrow cards. Card hover changes only its shadow, keeping its hit area stationary; action chips use CSS hover/focus visibility and stay visible on touch devices or while their menu is open.

The 3D-only freeze was a stopped render loop. Canvas resize/reconfiguration restored its configured `frameloop="never"` after the preparation controller's last commit. The controller did not subscribe to that state or viewport size, so it could remain stopped even though preparation reported idle. It now subscribes and restores demand/continuous rendering when committed work is ready. Pending asset work and suspended 2D views continue to stop rendering.

Validation:
- Reproduced on previous production 8604571 using the Aurelia guest fixture: first switch to 3D-only plus camera drag yielded zero actual main-scene draws.
- Fixed production-mode build: repeated 3D → Split → 2D → 3D → Split → 3D camera drags continue to produce actual scene draws. Rain also continues drawing in 3D-only.
- Browser layout fixture renders the real ProjectCard markup/CSS with mocked project/AI data; equal card widths/heights, aligned 40-pixel footer buttons, and stationary edge hover pass at 1200, 800, 390 and 320 pixels. This fixture does not exercise authenticated dashboard publishing.
- 39 rendering regression tests pass, including a resize-reset regression that also keeps pending preparation stopped.
- TypeScript and full production webpack build pass. Lint comparison adds no diagnostics; pre-existing card lint findings remain.

Local ignored evidence: `artifacts/cards-3d-view/` (before/after logs, screenshots, draw counters, build logs and lint comparison). No saved user project was modified.
