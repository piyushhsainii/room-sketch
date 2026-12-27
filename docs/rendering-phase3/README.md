# RoomSketch Phase 3 rendering plan

**Start with performance instrumentation and one fixed bathroom view.** Ship the first visible improvement as a small comparison of tile highlights, contact shadows and window bounce. Approve each change independently before combining them. Keep Standard as the default during evaluation.

See the [Phase 3 implementation report](IMPLEMENTATION.md) for local results, controls and open gates. The original audits below use Phase 2 measurements. Their thresholds, owners and release gates are proposals.

## Eight audits

| Workstream | First decision | Implementation dependency |
| --- | --- | --- |
| [Indirect lighting and global illumination](01-daylight.md) | Can a room estimate match the tracer closely enough? | 07 instrumentation, then 05 shadow-only control |
| [Materials and surface detail](02-materials.md) | Which maps improve the surface at normal viewing distance? | 07 residency counters and a fixed neutral light |
| [Mirrors and glossy reflections](03-reflections.md) | Which surfaces justify a second render? | 01 lighting baseline and 02 calibrated roughness |
| [Camera and cinematic post-processing](04-camera.md) | Can a saved camera produce the same framing everywhere? | 01 fixed exposure reference and 07 frame timing |
| [Shadows and ambient occlusion](05-shadows.md) | Where are contact shadows doubled? | 07 timing and a fixed camera before 01 tuning |
| [Procedural geometry and SDF meshes](06-geometry.md) | Which curves need an SDF? | 02 UV and material conventions, plus 07 memory accounting |
| [Adaptive performance and resource management](07-performance.md) | Which passes dominate time and memory? | Start here. Repeat after each change. |
| [High-resolution rendering and export](08-export.md) | Which resolutions fit safely on the device? | 04 framing contract, 06 export-safe meshes and 07 allocation limits |

## Delivery sequence

1. **Baseline and controls.** Start 07. Capture the current scene before adjusting materials. Freeze the camera, exposure and object IDs. Record both backends separately. Check that switching AO, reflections and bloom off removes the corresponding work.
2. **Bathroom pilot.** Calibrate 02 under a fixed neutral light, isolate shadow and AO contributions in 05, then evaluate 01. Use one toggle per candidate. If the combined scene misses budget, ship only the best-performing visible subset.
3. **Interior review.** Use the accepted light and material settings to tune 03 and 04. Verify the transition from orbit to settled image and capture. Repeat on a furnished living room to catch bathroom-specific tuning.
4. **Geometry and deliverables.** Trial 06 on a counter and basin, validate the export contracts in 08 and extend geometry only after round-trip tests. Run 07 again with all approved features enabled.
5. **Rollout.** Enable on an internal project first, then optional High quality. Collect opt-in diagnostics without project content. Promote individual features only after the device matrix passes. Disable individual features on regression.

## Evidence and gaps

The [Phase 2 audit](../RENDERING-PHASE-2-AUDIT.md) records a three-floor Balanced WebGL orbit on a GTX 1050 Ti at 1080p. Reducing active lights from 16 to eight lowered p95 from 41.6 to 35.1 ms. Disabling illumination yielded 20.9 ms with the same 2,122 draws. The eight-light setting still exceeds 33.3 ms by 1.8 ms. Check room coverage before accepting any further light reductions.

The High bathroom measured about 14 ms p95 on WebGL. The full editor WebGPU check verified selection, motion, export and simulated recovery. Native WebGPU frame timing, memory and cross-device comparisons still need baseline runs. The [existing profiler](../../scripts/profile-workspace-render.cjs) instruments WebGL. Add separate WebGPU measurements before comparing backends. The historical bathroom images include changes to several features and an older background. Use the current photo-free workspace for new captures.

## Shared release gates

| Constraint | Proposed gate | Action on a miss |
| --- | --- | --- |
| Standard editing | No extra initial graphics downloads or GPU passes. P95 within 5% of paired baseline. | Lazy-load the effect and remove inactive graph nodes. |
| Interactive High | At most 2 ms additional p95 during movement and 3 ms settled across all enabled effects. Keep single-room desktop p95 at or below 16.7 ms. | Drop the lowest-rated effect first. |
| Three-floor Balanced | Reach 33.3 ms p95 on the reference desktop before adding more default work. | Keep optional effects off during motion. Profile illumination and submission separately. |
| GPU resources | Start with a shared additional 48 MiB desktop and 16 MiB constrained-device pool for live features. Account for peak overlap during swaps. | Evict unreferenced resources. Use lower-resolution variants. |
| Startup and stability | No more than 5% regression in median time to first editable frame. No sustained growth across ten mode switches. | Block promotion and identify retained resources. |
| Usability | Existing projects, undo, picking, keyboard controls, camera recall and recovery pass. A disabled feature must release its optional work. | Restore the previous feature default. |

Per-feature estimates are ceilings for isolated experiments. Their sum exceeds the shared allowance. Measure the combined workload before enabling a preset. Export gets a separate budget only while an export job is active.

## Repeatable comparison

- Use a bathroom at eye level and overhead, a windowless adjoining room, a furnished living room with a mirror, and the three-floor campus. Pin document revision, camera pose, resolution, pixel ratio, sun time, weather, assets, grade and exposure. Keep a neutral gray patch and an unlit corner in view where possible.
- Test a discrete desktop, integrated laptop and constrained mobile device. Record OS, browser, GPU, power mode, backend and fallback reason. Use a common 1080p viewport for desktops and record native mobile dimensions. Mark inaccessible devices untested.
- Warm shaders and wait for assets. Run five paired A/B trials with alternating order. Measure 30 seconds of orbit, a scripted drag, 10 seconds of settling and 60 seconds idle. Report median and p95 frame intervals, GPU time where supported, long tasks, draws, render passes, peak allocations and time to first edit. Report cold loading separately.
- Save matched PNGs, enlarged crops and a motion clip. Shuffle A/B labels. Ask three reviewers to identify the better result for the specific target and flag artifacts. Require a majority preference in four of five representative pairs, with no blocking defect. A speed-only change passes when reviewers see no material loss and timing improves.
- For each candidate record the commit, feature switches, raw timing files, screenshots, device coverage, failure reproduction, fallback and ship/defer decision. Recheck the original design after save and reload. Keep numerical visual metrics tied to their specific crop.

## First release decision

Approve the smallest combination of visible improvements that meets the shared gates. Keep expensive still-only refinements behind an explicit export action. A new generator, model download or renderer dependency needs a measured benefit before it enters the startup path.
