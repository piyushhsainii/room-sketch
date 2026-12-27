# High-resolution rendering and export

[Phase 3 plan](README.md) · Proposed owner — Export engineer

**Visual target** — A designer should be able to export the exact saved view at presentation resolution with predictable framing, clean edges and visible progress.

## Current behavior and risk

The existing snapshot path produces JPEG at quality 0.82 and WebGPU Save PNG uses the current canvas. The progressive preview already uses 192 samples, four bounces and an 8 × 8 tile schedule. A tile schedule can still allocate full-frame buffers. A 3840 × 2160 RGBA16F buffer alone needs about 63.3 MiB.

[3DScene.tsx](../../components/workspace/3DScene.tsx) · [WebGPUReviewPanel.tsx](../../components/workspace/WebGPUReviewPanel.tsx) · [PhotorealisticPreview.tsx](../../components/workspace/PhotorealisticPreview.tsx) · [trace-display.ts](../../components/workspace/lib/trace-display.ts) · [CameraViewPicker.tsx](../../components/workspace/CameraViewPicker.tsx)

## Recommended approach

Use a dedicated, lazy export job with a frozen scene revision and camera. Render a single offscreen frame when safe. Use bounded tiles and overlap for larger images. Keep quick viewport capture available.

**Dependencies** — 04 framing contract, 06 export-safe meshes and 07 allocation limits

## Implementation sequence

1. Define exact presets by pixels, including 1920 × 1080, 2560 × 1440 and 3840 × 2160, portrait and current aspect. Preview the crop with an overlay. Record renderer, camera, project revision, seed, color profile and alpha policy.

2. Estimate peak allocation for color, normals, depth, accumulation, denoising, readback and encoder memory. Check adapter limits before allocating. Select a tile size from remaining memory. Use off-axis subfrusta, a shared exposure and deterministic samples.

3. Pad tiles by the filter radius and crop before assembly. Use full-frame low-resolution context for wide effects or disable incompatible effects with a clear preview. Keep transparent edges correctly premultiplied and remove the stage only when requested. Preserve reflection lighting.

4. Stream completed rows to a worker encoder where supported. Report completed tiles and samples. Allow cancellation between work units. Restore camera, render targets and quality in a finally block. Revoke object URLs and discard stale results after a project switch.

## Editor experience

Present Quick PNG and Presentation export in one menu. Show exact dimensions, estimated memory class, background choice and a cancel button. Disable incompatible transparency formats with an explanation. Show an estimate only after timing initial tiles.

## Proposed performance limits

Zero extra buffers while idle. Start with 512 px tiles on constrained devices. Bound temporary GPU memory to 96 MiB beyond the live scene and account separately for CPU encoding. Target cancellation acknowledgment within 500 ms.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Decode actual exported files and assert width, height, alpha and color space. Compare a tiled 1080p output to a single-pass reference with the same seed. Check one-pixel lines, tile seams and window bloom at 200% zoom.

2. Export a saved view after changing the live camera. Verify framing within two pixels, no selection handles and a clean transparent edge over black and white. Test PNG download and legacy JPEG thumbnails independently.

3. Cancel at the first, middle and last tile. Simulate device loss, missing textures and a rejected allocation. Confirm no partial file is presented as complete, the editor resumes and a smaller retry succeeds.

## Rollback

Offer the next smaller preset with its actual dimensions and require the user to choose it. Keep the original quick PNG and snapshot routes available.

[All audits](README.md) · [Indirect lighting and global illumination](01-daylight.md)
