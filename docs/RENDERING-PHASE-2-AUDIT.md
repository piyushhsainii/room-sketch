# Phase 2 photorealism audit

## First implementation

| Expanded bathroom before | Expanded bathroom after |
| --- | --- |
| ![Original straight shell](rendering-phase2/before.jpg) | ![Contoured tub and daylight fill](rendering-phase2/after.jpg) |

Same scene, camera, emerald finish and manual exposure. The right image combines new geometry and lighting. It cannot isolate their individual contributions. The current framing crops the mirror and the exterior is still featureless.

- [Tub geometry](../components/workspace/lib/bath-shell.ts) samples 20 rounded SDF cross-sections and joins them into a closed tapered porcelain mesh. The existing template caches the result. The towel follows a separate continuous fold. No per-pixel ray marching or project migration is needed.
- **Daylight bounce (High)** adds diffuse fill inside the same containment bounds as the window lights. Strength depends on glazing, window area and room area. The tint uses the room wall color. This approximation cannot model furniture occlusion or true multi-bounce transport. Disable it for direct comparisons. Preview lights stay out of the tracer.
- **Auto exposure** now blends GPU meter readings over a 120 ms time constant. Independent still captures meter directly and leave interactive history intact.
- **Backend comparison** runs with `node scripts/phase2-render-probe.cjs` at http://127.0.0.1:3188/. The [captured pair](rendering-phase2/backends.jpg) shows WebGPU above the forced WebGL 2 backend of Three's WebGPURenderer. Both render the same small scene with a TSL height-dependent tint. Updating transforms and drawing a warm-up frame resolved an initially black WebGPU frame on this device. This exercise excludes the editor, planar reflections, containment shaders and path tracing.

One paired High run at 900 × 620, DPR 1, on a GTX 1050 Ti measured 6.9 ms median and 7.1 ms p95 for both orbit runs. Mean triangle counts rose from approximately 26,141 to 29,676. No context losses occurred. These are development frame intervals, not GPU timings. Keep WebGPU isolated pending the remaining gates below. Next compare the wider mirror view, exterior detail, adjacent-room leakage and motion at 1080p.

**Decision to make.** Which visible problems require a new renderer, and which can be fixed in assets or in the existing WebGL passes? Start with daylight and reflection accuracy. Make a WebGPU rollout conditional on measured gains.

## Establish a controlled baseline

1. Use the [bathroom fixture](../scripts/phase1-bathroom.cjs) with the [render benchmark](../scripts/profile-workspace-render.cjs). Set PROFILE_BATHROOM=true and PROFILE_HARDWARE=true. Run the existing campus cases separately with PROFILE_FLOORS=1,3. The harness needs Chrome, a local Next build and the verification-campus document referenced in the script.
2. Record the commit, browser, GPU, resolution, pixel ratio, quality, camera, weather, time, exposure and finish. Start at 900 × 620 for continuity, then test 1080p and high DPI on discrete and integrated GPUs. Repeat each case three times after warmup. Record cold start separately.
3. Freeze the new 5.4 × 4.8 m layout. North vanity and mirror share X 2.05. The east tub and window share Z 2.42. The rotated tub begins at X 3.921 and the vanity ends at X 2.908. Preserve this gap. The [Phase 1 report](RENDERING-PHASE-1.md) used a smaller layout and changed paint to tile. Capture fresh pairs with identical finishes.
4. Capture eye level, overhead, grazing tile angle and mirror close-up. Check the actual eye-level framing before comparing. The benchmark times orbit motion separately. Record a slow pan, a furniture drag and the first second after stopping. Compare Standard High against a settled path-traced view, documenting differences in sky and exposure.

## Audit order and evidence

| Priority | Test | Evidence required before proceeding |
| --- | --- | --- |
| P0 · Layout and geometry | Check rotated bounds, opening swings, sink rim, tap alignment and wall intersections. Compare existing tub with a beveled mesh at the same dimensions. | Annotated plan and close-ups. No intersections or floating fixtures. Keep the route from the door open. |
| P0 · Daylight | Lock exposure. Compare sun only, sky fill, window fill and tracing at morning, noon, overcast and night. Include an adjacent windowless room. | Matched crops of sill, ceiling and tub underside. Record clipped pixels and brightness in the adjacent room. Reject light leaks, duplicate illumination and loss of white ceramic detail. |
| P0 · Mirror and glazing | Compare moving, settled and exported views. Pan past two mirrors and open both sash types. Test reflection resolution and stale captures after edits. | Frame sequence and draw counts. Reflections follow the camera, window frames stay continuous and glass stays transparent. No recursive reflections. |
| P1 · Materials and shadows | Inspect grout scale across openings, repetitive normals, brass roughness, wood grain, tub contacts and AO halos. Toggle one map or effect at a time. | Same-size crops with edits recorded. Reject texture swimming, seam jumps and dark outlines. |
| P1 · Exposure and motion | Pan from dark walls to the window. Compare locked and automatic exposure, bloom off/on and adaptive resolution off/on. | Frame-by-frame luminance and motion timings. Flag exposure jumps, shimmer and resolution changes visible after settling. |
| P2 · WebGPU prototype | Inventory GLSL, containment hooks, reflector, depth/stencil, readback and preparation dependencies. Port one isolated room and one effect to Three.js nodes or compute. Test adapter failure and device loss. | Side-by-side feature matrix and timings. Verify WebGL fallback, saved views, selection, capture, material edits and the existing tracer. |
| P2 · SDF feasibility | Compare one parametric tub converted to a mesh with the beveled mesh control. | Compare silhouette, edit latency, UVs, triangles, picking and export. Defer if the mesh control is equivalent. |

## Proposed release gates

- Collect median and p95 frame intervals, GPU time where available, draw calls, texture allocations, peak memory estimate, time to first usable frame and time to settle. Check idle redraws and resource growth across ten quality switches.
- Keep Balanced p95 within 10% of the fresh baseline on each test device. Target 33.3 ms or less for single-room High at 1080p. Treat these as targets. The original three-floor run already exceeded 33.3 ms at p95.
- Require paired visual review with lighting, material detail and reflection accuracy scored separately. Reject any new blocker in geometry, persistence or capture. Brightness alone cannot measure realism.
- Deliver the capture pairs, raw timings, ranked issues with reproduction steps and a decision for each experiment. Keep WebGPU opt-in until it passes fallback tests and improves a documented bottleneck or visible defect. Roll back through renderer selection without rewriting saved projects.

## Three-floor lighting benchmark

The same furnished three-floor view ran at 1920 x 1080 in Chrome on a GTX 1050 Ti. The orbit benchmark measures browser frame intervals.

| Balanced overview | Median | p95 | Draw calls per rendered frame |
| --- | ---: | ---: | ---: |
| Original 16 active fixture lights | 34.7 ms | 41.6 ms | 2,122 |
| Fixture illumination disabled for diagnosis | 13.9 ms | 20.9 ms | 2,122 |
| Eight active fixture lights distributed across floors | 28.0 ms | 35.1 ms | 2,122 |

The eight-light budget applies to Balanced full-building views. The renderer continues to draw the fixtures. Some fixtures contribute less illumination because the budget reserves slots across floors and rooms. The remaining gap from 20.9 ms is measurable. The earlier resolution and edge-filter experiments were removed after they failed to improve p95.

## Live WebGPU editor verification

The opt-in editor draws the live camera, geometry, controls, and lights through Three.js WebGPU. The render pipeline uses GTAO and screen-space reflections at half resolution, with bloom, exposure, color grading and ACES output. Screen-space reflections depend on visible geometry. WebGL still handles the standard editor, Creator shots and path tracing.

An isolated Chrome run at 1920 × 1080 mounted FloorPlanEditor with a bathroom draft. Select → Move changed the tub X position from 4.48 m to 3.97 m. The panel exported a 2,405,297-byte PNG. Injecting a device-loss event and choosing Retry restored the same position. A simulated adapter failure allowed a return to WebGL. The test used a disposable draft. The earlier WebGL frame intervals are separate from these WebGPU checks.
