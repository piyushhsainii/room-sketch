# Lighting responsiveness fix — 6 December 2026

- Replaced batch-count/progress UI with a simple spinner and neutral preparation text.
- Display → Scene Quality → Lights toggles fixture illumination and glow, retaining fixture geometry and independent sunlight. Omitted `lightsEnabled` remains enabled; ordinary snapshot persistence stores the preference. No database migration.
- Scene-wide actual fixture lights capped at 8/16/32 for Performance/Balanced/High (previously 24/64/96). The existing allocation still spreads coverage between rooms, floors, garden and coves before duplicates. Very large scenes intentionally use representative lights rather than one real emitter for every fixture.
- Fixture point/spot shadows disabled in the interactive workspace; sunlight retains its shadow map. Static maps refresh once per edit/asset/light change, and during actual transforms, rather than running a 1.2-second redraw loop.
- Removed the extra full-scene High contact-shadow capture. Inexpensive furniture contacts remain. Navigation uses see-through glass without the extra transmission scene render; photorealistic material metadata retains original glass parameters.
- Renderer guard coalesces repeated preparation attempts and does not treat auxiliary depth/reflection passes as a new main-view topology.
- Internal preparation counters no longer rerender the outer editor Canvas after every batch.

## Validation

Production webpack build and TypeScript passed. 38 targeted regression tests passed. Existing FloorPlanEditor ESLint errors/warnings remain; compare baseline diagnostics rather than claiming the legacy file is lint-clean.

An isolated production-mode Chrome guest session used the existing Aurelia fixture (20 rooms, 93 lights, 79 furniture items on its ground floor), at night, 1500×1000 and DPR 1. No saved project was changed. Previous production commit d753882 and the new build ran on the same machine, one measured run each; these are diagnostic observations, not universal latency guarantees or full transition duration.

| Action | Previous largest long task | Fixed largest long task |
| --- | ---: | ---: |
| Initial Performance scene | 366 ms | 371 ms |
| Performance → High | 24,969 ms | 364 ms |
| High camera orbit | 99 ms | No recorded long tasks (≥50 ms) |
| Lights off / on | Unavailable | No recorded long tasks (≥50 ms) |

The fixed High switch had 503 ms total recorded long-task time, versus 25,329 ms previously. Both Lights states reached idle, and the persisted preference survived reload. Initial load still has a ~0.37-second longest task in this run; this patch does not claim zero cold GPU/driver work. Nighttime fixture illumination is deliberately approximate under the cap.

Raw local evidence: `artifacts/lighting-responsiveness/{baseline,after}/result.json`, screenshots, build logs and lint comparison. These artifacts are ignored and are not shipped.
