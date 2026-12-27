# Camera and cinematic post-processing

[Phase 3 plan](README.md) · Proposed owner — Camera and editor engineer

**Visual target** — An eye-level bathroom view should keep vertical lines straight and preserve detail in both the window frame and dark grout.

## Current behavior and risk

Saved CameraView entries contain position and target. WebGL already meters exposure and applies grading. WebGPU applies a manual exposure, color profile and bloom. The two pipelines need consistent framing and exposure before adding lens effects.

[camera.ts](../../components/workspace/lib/camera.ts) · [CameraViewPicker.tsx](../../components/workspace/CameraViewPicker.tsx) · [useVisualSettings.ts](../../components/workspace/hooks/useVisualSettings.ts) · [preview-effects.ts](../../components/workspace/lib/preview-effects.ts) · [WebGPUReview.ts](../../components/workspace/WebGPUReview.ts)

## Recommended approach

Prioritize focal length, vertical correction and matched tone mapping. Keep depth of field opt-in for stills. Evaluate temporal antialiasing only after motion vectors and reliable history invalidation are available.

**Dependencies** — 01 fixed exposure reference and 07 frame timing

## Implementation sequence

1. Specify focal length in 35 mm equivalent with a documented horizontal sensor width and aspect conversion. Store optional lens fields with defaults matching legacy views. Validate finite ranges and test portrait crops.

2. Implement vertical correction with a level camera and asymmetric projection. Reuse the exact projection for picking, transforms, mirrors and snapshots. Apply a near-plane guard when close to walls.

3. Align both renderers on linear lighting, exposure, grading, bloom and one output transfer. Use a small luminance meter and bounded adaptation. Freeze the meter during still export and keep capture history separate.

4. Prototype half-resolution depth of field using linear depth and bounded blur. Protect foreground silhouettes, transparent panes and guide overlays. Disable blur during transforms and give focus picking an explicit exit.

## Editor experience

Offer Architectural, Natural and Cinematic presets through the existing controls. Show focal length and focus distance in familiar units. Keep a reset, keyboard-adjustable controls and an immediate original-view comparison.

## Proposed performance limits

0.5 ms for added live work. Allow up to 2 ms for an explicitly enabled still-preview effect outside the editing budget. Cap additional history at 16 MiB.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Reload a legacy view, save a corrected view and compare 16:9, square and portrait PNGs. Require less than two pixels of landmark drift at the same aspect ratio.

2. Pan from the vanity to the window and back. Plot luminance per frame. Require locked exposure to stay fixed and auto exposure to settle without oscillation. Compare neutral patches across backends within 5% at a fixed grade.

3. Select a faucet near the frame edge after lens shift. Test focus on glass, moving furniture, undo, camera cuts and device loss. Reject persistent ghost images or blurred selection outlines.

## Rollback

Restore the previous projection and natural profile. Bypass optional blur and clear temporal state on camera cuts, resize, mode switch and retry.

[All audits](README.md) · [Shadows and ambient occlusion](05-shadows.md)
