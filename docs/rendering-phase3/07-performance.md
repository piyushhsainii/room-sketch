# Adaptive performance and resource management

[Phase 3 plan](README.md) · Proposed owner — Performance engineer

**Visual target** — Dragging a chair in a three-floor project should respond immediately. The view should settle to a crisp image without flickering or repeatedly changing quality.

## Current behavior and risk

The 1080p GTX 1050 Ti three-floor test measured 41.6 ms p95 with 16 lights, 20.9 ms with illumination disabled and 35.1 ms with eight lights. Draw calls stayed at 2,122. The eight-light policy reduces coverage. The earlier smaller-buffer and edge-filter experiments produced little benefit. Native WebGPU needs its own measurements.

[useSceneQuality.ts](../../components/workspace/hooks/useSceneQuality.ts) · [render-light-budget.ts](../../components/workspace/lib/render-light-budget.ts) · [render-resolution.ts](../../components/workspace/lib/render-resolution.ts) · [furniture-quality.ts](../../components/workspace/lib/furniture-quality.ts) · [PreviewEffects.tsx](../../components/workspace/PreviewEffects.tsx) · [WebGPUReview.ts](../../components/workspace/WebGPUReview.ts)

## Recommended approach

Start with deterministic local feedback using measured frame intervals, visible workload and estimated resource cost. Train a predictor only if a later study shows a consistent advantage over this policy. Avoid model downloads, remote inference and persistent device identifiers.

**Dependencies** — Start here. Repeat after each change.

## Implementation sequence

1. Instrument actual WebGPU submissions and WebGL draws independently. Record active renderer, resolution, light count, pending assets, GPU timestamps when supported, CPU submission time, missed frames and first usable frame. Exclude idle and loading samples from navigation metrics and report them separately.

2. Run controlled trials for room or floor light lists, distance rejection and cached diffuse contributions from lower-ranked fixtures. Keep the same light power in the comparison images. Compare against the eight-light baseline and check every occupied room for unintended darkness.

3. Create an optional Auto mode. Start from Balanced. After warm-up, step down one effect after two consecutive two-second windows above budget. Step up only after ten seconds under 75% of budget. Hold each tier for at least five seconds. Never change geometry under a pointer or quality during export.

4. Allocate a shared memory pool. Prioritize visible textures, stage higher LODs asynchronously, evict least-recently-used unreferenced resources and cancel stale loads. Precompile only active graph variants. Dispose render targets on close, loss and navigation. Test recovery without replacing the draft.

## Editor experience

Keep manual Low, Balanced and High choices sticky. Auto should show the effective tier and a short explanation when reduced. Offer a manual override. Store the choice locally. Respect battery-sensitive devices by avoiding continuous redraw while idle.

## Proposed performance limits

Target 33.3 ms p95 or better for the three-floor reference and 16.7 ms for a single room on the reference desktop. Controller overhead below 0.3 ms per frame. No new startup network requests for Auto.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Run five paired trials per renderer and tier on integrated, discrete and mobile hardware. Alternate A/B order and record power state, browser version and pixel ratio. Require a stable improvement in at least four pairs and report the median paired delta.

2. Replay a 30-second orbit, a drag, floor switch, ten quality switches and one minute idle. Require no repeated tier oscillation, no continuous idle render loop and a stable resource count after warm-up.

3. Inject adapter failure, memory pressure and device loss during a drag and a pending LOD load. Verify the last committed edit, selection, undo and fallback capture. Confirm keyboard users can override Auto.

## Rollback

Disable Auto per device after repeated recovery failures. Restore the last manual tier and retain on-demand rendering. Ship expensive features individually behind reversible flags.

[All audits](README.md) · [High-resolution rendering and export](08-export.md)
