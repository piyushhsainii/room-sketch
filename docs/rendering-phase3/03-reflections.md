# Mirrors and glossy reflections

[Phase 3 plan](README.md) · Proposed owner — Rendering engineer

**Visual target** — The vanity mirror should retain the opposite wall as the camera pans, while emerald tiles show a softer version of the window.

## Current behavior and risk

WebGL selects one visible planar reflector and reduces its size during motion. WebGPU uses half-resolution screen-space reflections. Its mirror toggle changes a multiplier, so the graph may still execute the reflection pass. The screen buffer lacks objects outside the current view.

[MirrorLighting.tsx](../../components/workspace/MirrorLighting.tsx) · [mirror-faces.ts](../../components/workspace/lib/mirror-faces.ts) · [WebGPUReview.ts](../../components/workspace/WebGPUReview.ts) · [PreviewGlassMaterial.tsx](../../components/workspace/PreviewGlassMaterial.tsx)

## Recommended approach

Use one planar reflection for the dominant mirror, a cached room environment for rough materials and screen-space detail only where it improves a visible surface. Compare the cost of each layer independently.

**Dependencies** — 01 lighting baseline and 02 calibrated roughness

## Implementation sequence

1. Use the existing mirror selector on both backends. Rank projected area and facing, retain the current winner until a challenger clearly dominates, and respect visibility, floor and camera layers.

2. Reflect the camera across the selected plane, clip at the surface and exclude mirror recursion, selection guides and UI. Preserve render targets and viewport in a finally block. Use the same camera transform for export.

3. Prototype one parallax-corrected room probe with roughness filtering. Update faces incrementally after edits. Keep the previous complete probe until all six faces are ready. Omit dynamic guides and avoid displaying a probe from another room.

4. Blend screen-space hits by confidence, edge distance, normal and roughness. Fall back to the local probe for misses. Use a graph without SSR for disabled reflections and measure whether the GPU pass disappears.

## Editor experience

Keep Live mirrors as the user switch. Expose a separate glossy-reflections preference only if users need independent control. Make the fallback consistent during drag, capture and device recovery.

## Proposed performance limits

1.2 ms settled total for optional reflection work. Start with a 512 px mirror and one 128 px cube. Limit the pool to 16 MiB including depth, filtered copies and staging.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Place a striped object behind the camera and a second mirror at right angles. Pan until the object leaves screen space. Verify the primary mirror retains the object and recursion stops after one reflection.

2. Move the vanity, edit the opposite wall and change sunlight. Check that the next settled capture updates, including after retry. Confirm mirrored alignment within two pixels at 1080p against a reflected-camera reference.

3. Compare GPU passes with reflections off, one mirror, two mirrors and no reflective surfaces. Reject persistent extra draws when disabled or a jump in brightness at screen edges.

## Rollback

Disable SSR first, then room probes. Keep one planar mirror where affordable and use the neutral environment elsewhere.

[All audits](README.md) · [Camera and cinematic post-processing](04-camera.md)
