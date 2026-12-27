# Shadows and ambient occlusion

[Phase 3 plan](README.md) · Proposed owner — Lighting engineer

**Visual target** — The tub should sit firmly on the floor, the towel should cast a small contact shadow and the window shadow should soften with distance.

## Current behavior and risk

The sun projection already snaps to texels. WebGL caches static shadows and uses contact decals plus depth-based AO. WebGPU enables shadows and half-resolution GTAO with eight samples. Layering all three grounding techniques can darken the same contact twice.

[SceneShadowCache.tsx](../../components/workspace/SceneShadowCache.tsx) · [daylight.ts](../../components/workspace/lib/daylight.ts) · [FurnitureContactShadows.tsx](../../components/workspace/mesh/FurnitureContactShadows.tsx) · [preview-shaders.ts](../../components/workspace/lib/preview-shaders.ts) · [WebGPUReview.ts](../../components/workspace/WebGPUReview.ts)

## Recommended approach

Calibrate the existing layers before adding softer shadows. Use one cached directional map. Test blocker-based variable penumbra on High for the sun only. Reserve physically sampled area-light shadows for progressive stills unless the live prototype meets budget.

**Dependencies** — 07 timing and a fixed camera before 01 tuning

## Implementation sequence

1. Capture direct shadows, decals and AO independently. Map which surfaces receive each term. Apply occlusion primarily to indirect light. Avoid attenuating bright direct sunlight and emissive fixture pixels.

2. Compute bias from world-space texel size and light angle. Fit the projection to the building, keep snapping stable and refresh on geometry, light, material alpha or asset-load changes. Check WebGPU refreshes separately.

3. Use a depth- and normal-aware AO upsample. Clamp world-space radius near thin walls. Test four taps during navigation and eight after settling. Remove the AO node entirely when disabled and compare GPU timestamps.

4. Prototype a small blocker search and bounded filter kernel on one sun shadow. Cache the result while static. In motion use the existing filter. Limit shadow-casting fixtures by projected contribution and avoid switching winners each frame.

## Editor experience

Keep Ambient occlusion as one switch across renderers. Give users a gentle default. Hide sampling terminology. Let the existing quality tier choose shadow softness. Show final shadows before saving an image.

## Proposed performance limits

0.7 ms settled incremental work, including filtering. A 2048² 32-bit depth map alone costs 16 MiB. Reuse the existing map and reserve at most 8 MiB more for filtering.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Inspect a white tub on pale concrete, chair feet, a wall corner, a floating vanity and a thin partition. Compare the contact strip with an adjacent floor patch. Reject black outlines, detached shadows and through-wall occlusion.

2. Orbit a stationary room, then move a fixture and undo. Require zero static shadow refreshes during camera-only orbit for fixed coverage. Verify the settled shadow changes after the edit and matches after undo.

3. Compare the exact same PNG crop with AO off and on. Check the GPU pass count and timings too. Verify direct-lit white patches change by less than 3% while contact detail improves in four of five blind pairs.

## Rollback

Reduce the filter kernel, then restore fixed soft shadows. Retain a contact decal only where the receiving surface and furniture footprint are valid.

[All audits](README.md) · [Procedural geometry and SDF meshes](06-geometry.md)
