# RoomSketch Phase 3 implementation and checks

Local editor pilot on Chrome, GTX 1050 Ti, 1920 × 1080, device scale 1. The [overview](evidence/overview.jpg) and [interior](evidence/interior.jpg) are real editor captures. The interior test used a fixed camera in a disposable bathroom after a simulated device loss. The pictures use different views and settings, so they cannot establish a percentage improvement in realism.

## What to try

| Audit | Where to look | Implementation and limits |
|---|---|---|
| 01 Daylight | Scene quality → High → Lighting & camera → Daylight bounce | Room bounds constrain window fill. Four visibility samples respond to furniture. Compare the back wall with bounce disabled. This approximates indirect light. |
| 02 Materials | Wall material picker → subway tile | Four glazes, three finishes, two bonds and two widths. Compare matte and gloss under the same window. Finish masks, oak, brass and ceramic detail use the existing material pipeline. |
| 03 Reflections | Live mirrors, then WebGPU editor on High → Interior reflections | One live planar mirror, with a 15% preference for the current surface to prevent rapid switches. High adds screen-space reflections. Optional room capture rotates through six 128 px faces while still. Two targets keep incomplete cubes off screen. |
| 04 Camera | Camera → Lens, Keep verticals straight, Compare original | Adjust lens and vertical shift, save views and compare framing. Optional automatic exposure uses bounded luminance metering. WebGL smooths changes. WebGPU uses a 4 × 4 sample grid without temporal smoothing. Depth of field applies to stills. |
| 05 Shadows | Toggle Ambient occlusion around furniture and wall contacts | Fitted sun shadows, a separate reusable WebGPU sun map and motion-aware AO. The sun still uses filtered shadow maps. Variable penumbra shadows remain experimental design work. |
| 06 Geometry | Select a supported vanity, kitchen sink or base cabinet → Countertop | Opt into a rounded top, change thickness and corner radius, and try an inset basin on supported units. Parametric meshes retain editor and export compatibility. No general SDF editor. |
| 07 Performance | Scene quality → Auto | Balanced remains the default. Two slow or five fast two-second navigation windows queue a tier change. It waits for a stationary, unlocked frame. The idle model cache estimates buffer and texture bytes and evicts unused entries above 8 or 24 MiB. These are cache limits only. |
| 08 Export | Camera → Crop → PNG dimensions → Export PNG | Standard renderer uses 512 px tiles with 96 px borders, cancellation and a 9 MP limit. Quick PNG uses current aspect. WebGPU Save PNG captures the viewport separately. |

## Measurements

### Three-floor follow-up

The [paired 1080p run](evidence/three-floor-paired.json) met the 33.3 ms goal on the GTX 1050 Ti. Chrome ran the optimized case first, then the original path in a fresh context. Each used the same three-floor campus, Balanced WebGL, an oblique camera and five seconds of pointer motion followed by two seconds of damping. Timings describe browser frame intervals during frames with draws. The original 41.6 ms result below came from another session. Use the paired timings for estimating the change.

| Measure | Individual walls | Batched during motion |
|---|---:|---:|
| Frame interval p95 | 20.9 ms | 14.0 ms |
| Draws per frame | 2,122 | 1,269 |
| Triangles per frame | 133,108 | 133,108 |
| Point lights | 8 | 8 |
| Peak dedicated GPU memory in orbit | 311.3 MiB | 304.0 MiB |
| Peak shared GPU memory in orbit | 30.9 MiB | 32.4 MiB |

Opaque wall paint shares instance draws across matching box faces. Each textured face retains its material. The first pilot also batched stationary frames and changed 3,763 of 2,073,600 pixels in the angled view. The final code restricts batching to motion. Settled PNGs had identical SHA-256 hashes. Capture uses original geometry. During motion, rounding at edges can differ. No change to the existing resolution policy, geometry detail or lighting budget was required. Both paths refreshed shadows after editing.

Windows sampled Chrome's GPU process about twice a second. Each seven-second orbit window contained 13 samples. These totals include compositor and driver resources and can miss short spikes. They do not isolate the incremental memory of individual effects.

The [SwiftShader software test](evidence/three-floor-software.json) completed at 900 × 620 with 375.1 ms p95 and no context loss. It is too slow for interactive navigation. Only one physical adapter was available. Integrated, mobile and other discrete hardware remain unverified.

### High WebGPU editor memory and recovery

The [bathroom memory traces](evidence/webgpu-memory.json) cover three runs with the same camera, device and interaction sequence. Windows sampled the isolated Chrome GPU process. Values are MiB. Peak dedicated and shared readings can occur at different times.

| Change | Idle dedicated median | Dedicated peak | Shared peak |
|---|---:|---:|---:|
| Before | 783.3 | 858.3 | 118.9 |
| Release inactive WebGL targets | 779.5 | 893.7 | 119.3 |
| Also release failed WebGPU renderer before fallback | 779.3 | 852.4 | 115.9 |

The largest peak occurred during capture and simulated recovery. One run per variant cannot establish a durable reduction. The final run preserved selection and the moved tub through retry, captured a 2,383,257 byte PNG, returned to WebGL on an unavailable adapter and submitted zero frames during the five-second idle check. WebGPU orbit submission p95 was 7.3 ms across all three runs. The full automated suite passed 967 tests in 87 suites, and TypeScript passed.

### Earlier pilot

* Over five idle seconds in Select mode the [earlier build](evidence/p3-before-steady.json) acquired 723 WebGPU canvas textures and began 15,906 render passes. The [updated build](evidence/p3-final-steady.json) recorded zero of each. The [interior idle check](evidence/p3-inside-idle-inside.json) also recorded zero.
* Two High bathroom orbit runs recorded [619 frames](evidence/p3-final-orbit.json) and [603 frames](evidence/p3-inside-orbit.json). Median submission interval was 7.8 ms in both. P95 was 9.4 and 9.2 ms. The timer measures successive canvas texture acquisitions, excluding intervals below 1 ms. This does not establish GPU time, display FPS or input latency. No matched Phase 2 orbit delta is available.
* In the editor the tub moved from x 4.48 m to 3.97 m, WebGPU produced a 2,383,257 byte PNG, simulated loss and retry retained 3.97 m, and an unavailable adapter allowed return to WebGL. The standard camera cancelled an export, then encoded and decoded 960 × 481 and 3840 × 2160 PNGs.
* [Three-floor Balanced](evidence/three-floor.json) produced 2,122 draws, 8 point lights, 34.7 ms median and 41.6 ms p95. Shadow refresh after editing passed. At 900 × 620 p95 was also 41.6 ms. A [four-light trial](evidence/four-lights.json) also gave 41.6 ms, so the editor retains eight for room coverage. Lower pixel count alone did not meet 33.3 ms. The historical Phase 2 result was 35.1 ms. Repeat with paired production builds before attributing the difference.

## Reproduction and release limits

For the paired three-floor run on Windows with the verification-campus fixture available, run the following in a fresh PowerShell session. The sampler uses the Chrome GPU PID. Use a separate label for each device and run order. Set PROFILE_WALLS to forward to test the original first. The optional PROFILE_CHROME variable selects a Chrome executable on another desktop. Windows counters are only available on Windows.

```powershell
$env:PROFILE_DEV='true'
$env:PROFILE_HARDWARE='true'
$env:PROFILE_GPU_MEMORY='true'
$env:PROFILE_WALLS='reverse'
node scripts/profile-workspace-render.cjs campus-reverse
```

The report is written to `artifacts/render-performance/campus-reverse/comparison.json`. Keep the original PNG timestamps when reprocessing samples. To repeat just the WebGPU bathroom test, clear PROFILE_WALLS and set PROFILE_PHASE3 and PROFILE_BATHROOM to true. Run the same command with a new output label.

Use the existing verification-campus fixture with the workspace profiler on Windows Chrome. Set PROFILE_PHASE3, PROFILE_HARDWARE and PROFILE_DEV to true and run `node scripts/profile-workspace-render.cjs phase3-local`. The benchmark-only editor uses a disposable plan and fixed 1080p pointer positions. The profiler covers WebGPU interaction, then the WebGL building fixtures. The additional fixed interior and tiled export checks were separate browser runs.

Keep the optional features opt-in pending paired production timings, integrated and mobile GPU checks, peak GPU allocation measurements, real device loss, tiled seam and alpha review, and a second furnished interior. The original audit thresholds remain release criteria for evaluation. No deployment was performed.
