# WebGPU and bathroom visual review

## Visual changes

Compare [the previous bathroom](evidence/arch-before.jpg) and [the updated bathroom](evidence/arch-after.jpg) from the same WebGL review camera. The previous image comes from the earlier interior realism run. Open the bathroom in Solid, High, with live mirrors and window daylight enabled to inspect it in the editor.

* Raised reference mirrors up to 15 cm deep use an arched metal frame. Their reflection uses the actual curved outline. Freestanding mirrors retain the easel. This is a placement heuristic, so other thin, raised reference mirrors change too.
* The tub has a curved metal spout and cross handles. Both faucets have mounting collars. The fixture footprint and fitted height remain unchanged.
* Sun-facing window lights gain a quadratic highlight. The term vanishes for shaded windows and at night. Window color, glazing transmission and exposure remain independently controlled. This is an artistic lighting adjustment. The bright exterior still lacks the depth visible in the reference.

## Performance changes

The WebGPU surface attachment stores metallic and roughness values in two half-float channels. The previous four-channel attachment also stored two constants. At 1920 × 1080 this saves 8,294,400 bytes of uncompressed attachment storage, excluding driver overhead. This is a calculation, not a measurement of process memory.

The reflection shader skips pixels with a zero normal. This avoids tracing the empty backdrop and keeps glass that writes a normal without depth. The opaque platform draws late to allow depth rejection under the model. The renderer keeps all bloom levels, reflection resolution, AO samples and lighting settings. An experimental lighting branch darkened the platform and was discarded. A weak-reflection cutoff also changed the image and was discarded.

## Benchmark method

The disposable Windows Chrome editor uses a GTX 1050 Ti at 1920 × 1080, High, with the bathroom fixture and a development server. Set PROFILE_DEV, PROFILE_HARDWARE, PROFILE_PHASE3, PROFILE_BATHROOM and PROFILE_GPU_PASSES to true. Run `node scripts/profile-workspace-render.cjs <unique-label>` with the campus fixture present and a separate Next development directory. The benchmark moves the tub, saves a PNG, simulates device loss, retries, orbits and checks fallback with an unavailable adapter.

The optional profiler uses WebGPU timestamp queries for every tenth canvas acquisition until the 2,048-query budget runs out. It drops boundary groups. Each retained sample sums 22 render-pass durations. These sums exclude queue gaps, CPU work and presentation. The separate orbit metric times canvas acquisitions, which can vary with other activity. Neither is a display FPS measurement. The comparison keeps the revised fixtures and changes only renderer code. Screenshots check the stationary editor view and cannot establish parity for every angle.

## Results

| Run | Median pass sum, ms | P95 pass sum, ms | Orbit p95, ms |
| --- | ---: | ---: | ---: |
| [Control 1](evidence/gpu-pass-original-gpu-passes.json) | 6.23 | 8.00 | [10.2](evidence/gpu-pass-original-orbit.json) |
| [Updated 1](evidence/gpu-pass-stage-gpu-passes.json) | 4.85 | 5.64 | [8.9](evidence/gpu-pass-stage-orbit.json) |
| [Control 2](evidence/gpu-pass-control2-gpu-passes.json) | 4.98 | 5.24 | [8.8](evidence/gpu-pass-control2-orbit.json) |
| [Updated 2](evidence/gpu-pass-final-gpu-passes.json) | 4.85 | 5.44 | [9.1](evidence/gpu-pass-final-orbit.json) |

Each row includes 45 complete GPU samples. The second pair ran consecutively. Median GPU work fell in both pairs, but the second pair had slightly longer p95 intervals. There is no verified consistent speedup in end-to-end interaction. The original fixture before visual changes also recorded [7.3 ms](evidence/speed-before-orbit.json) without timestamp instrumentation. The scripted edit includes pauses and screenshots, so its intervals are unsuitable for measuring input latency.

The four stationary JPEGs with the updated fixtures had the same SHA-256 digest, 875192EB152FB8791B095078FB248FE4E997E8CDC4BBD15BEC8F55C7FB98CE73. Compare the [earlier fixtures](evidence/arch-webgpu-before.jpg) with the [updated fixtures](evidence/arch-webgpu-after.jpg). All four runs idled without passes. PNG capture, tub movement, retained position after simulated loss and unavailable-adapter fallback passed. After capture, placement tests prompted a 0.032 mm correction to the spout height.

The [WebGL visual check](evidence/arch-webgl.json) before the late platform draw recorded 14.2 ms bathroom p95 and 34.5 ms three-floor p95 at 1,165 draws. The earlier three-floor result was 13.9 ms. Treat this as unresolved variability. These measurements cover one desktop GPU and a development build.

The [final WebGL run](evidence/arch-final.json) with the height correction and late platform draw recorded 7 ms median and 14 ms p95 for the bathroom. The three-floor scene measured 21 ms median and 28 ms p95. Shadow refresh passed. All 981 tests and the TypeScript check passed.
