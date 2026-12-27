# Indirect lighting and global illumination

[Phase 3 plan](README.md) · Proposed owner — Lighting engineer

**Visual target** — The ceiling over the vanity should pick up a faint emerald tint. The room behind a closed wall should stay dark.

## Current behavior and risk

WindowDaylight estimates tint from four wall finishes and the floor. WebGL applies distance falloff inside the light bounds. WebGPU borrows the lights, but Three’s WebGL shader hooks do not supply the same containment or bounce math there. The separate tracer already uses four bounces. Comparing the two live backends without fixing that difference would misdiagnose missing fill as a material defect.

[DaylightEnvironment.tsx](../../components/workspace/DaylightEnvironment.tsx) · [daylight.ts](../../components/workspace/lib/daylight.ts) · [containment-shader.ts](../../components/workspace/lib/lights/containment-shader.ts) · [WebGPUReview.ts](../../components/workspace/WebGPUReview.ts) · [PhotorealisticPreview.tsx](../../components/workspace/PhotorealisticPreview.tsx)

## Recommended approach

Start with one shared room-light calculation. Spend the first experiment on room boundaries and daylight distribution. Full-screen ray marching would consume frame time even in rooms with no windows. Reserve multi-bounce transport for the existing progressive renderer.

**Dependencies** — 07 instrumentation, then 05 shadow-only control

## Implementation sequence

1. Extract a pure function returning aperture area, glazing transmission, orientation, room bounds, linear wall and floor tint, intensity cap and decay distance. Weight walls by visible area and exclude exterior finishes. Include floor elevation in containment.

2. Feed the same coefficients to WebGL uniforms and a WebGPU lighting node. Test room membership before evaluating indirect light. For concave rooms, use a cached floor mask or disable the estimate where rectangular containment leaks.

3. On High, test a small grid of irradiance samples per visible room. Trace a bounded number of visibility rays against static geometry after motion settles. Interpolate only within that room. Skip the grid if the simpler estimate wins the blind comparison.

4. Key results by floor, geometry revision, openings, finishes and solar state. Invalidate affected rooms on edits. Cancel obsolete jobs and publish a complete grid atomically. Keep the last valid simple estimate during recalculation.

## Editor experience

Reuse Window daylight and Daylight bounce. Tie the second to the first, explain unavailable settings inline, and let the user lock exposure during comparison. At night zero the solar term and preserve fixture lighting.

## Proposed performance limits

0.8 ms settled. No grid updates during motion. Limit optional grid storage to 4 MiB and staging to one room at a time.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Hold the bathroom camera, sun and exposure fixed. Capture direct only, current estimate, new estimate and a converged tracer reference. Sample ceiling, sill, tub underside and the adjacent closed room.

2. Repeat with opaque glazing, an open door, a second floor above the window and a dark painted wall. Confirm that closing an opening removes its contribution after undo and redo.

3. Require at least 15% lower median absolute linear luminance error across the three lit patches versus the current estimate, and less than 1% of reference white added in the sealed room. Reject color casts on neutral porcelain.

## Rollback

Disable the optional grid first. If room containment fails, revert to direct daylight for that room and record the geometry that failed.

[All audits](README.md) · [Materials and surface detail](02-materials.md)
