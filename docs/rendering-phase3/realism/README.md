# Bathroom and three-floor rendering review

[Before](before.jpg) · [After](after.jpg) · [WebGPU before](editor-before.jpg) · [WebGPU after](editor-after.jpg) · [Cinematic PNG](trace-384.png)

The first pair shows the same eye-level bathroom camera in WebGL. The editor pair shows the overhead WebGPU view. Compare within each pair. The path-traced PNG is a separate overhead render.

## What changed

1. Sun shadows soften with sun angle using shadow-map filtering. This approximates softness and does not calculate a physical penumbra for each blocker.
2. High-quality interior views get two procedural terrain layers and sky in one draw. Walking changes their relative position. The outside workspace stays neutral, without a background photo.
3. A third diffuse bounce carries surface tint through the room lighting approximation. Real-time editing uses the approximation. Cinematic traces rays.
4. The built-in bath and vanity gain a slatted wooden tray, candle and soap accessories. These are parts of the models, so existing projects using them also get the details.
5. In 3D Solid view, open Display, choose Photorealistic and check Cinematic. The long edge increases from 1080 to 1920 pixels, samples from 192 to 384, and bounces from four to seven with eight transmission bounces. Switching restarts accumulation. Use Save traced PNG to export. The [timed render](cinematic.json) took 730.7 seconds including startup. Some grain remains in shadow.

## Measurements

Chrome hardware rendering on one GTX 1050 Ti at 1920 × 1080 in an isolated Next development editor. Bathroom uses High and the three-floor fixture uses Balanced. Values are median / 95th-percentile frame intervals in milliseconds, lower is better. The WebGPU harness measures canvas texture requests during a scripted orbit. These are not displayed FPS. Test cases run serially and are sensitive to other system load.

| Scene | Before | After | Observations |
| --- | ---: | ---: | --- |
| WebGL bathroom | 7.1 / 14.1 | 7.0 / 13.9 | 150 to 154 draws, 32 textures |
| WebGPU bathroom | 7.4 / 9.0 | 7.7 / 9.3 | 22 passes per frame, zero frames in five idle seconds |
| WebGL three floors | 13.8 / 14.0 | 14.0 / 21.0 | 1,165 to 711 draws, unchanged 134,538 triangles and 42 textures, shadow refresh after edit passed |
| WebGPU three floors, individual then batched | 30.9 / 75.1 | 27.0 / 84.2 | 2,029 to 722 draws, 15 passes per frame |

On the first experimental build, running batched first gave 24.1 / 118.9 versus 19.2 / 35.6 without batching. We removed an experimental light-position branch and retained instance buffers between gestures. On the next run with order reversed, measured GPU pass sums fell from 6.16 to 5.44 ms median. GPU queries cover only the sampled render passes. They exclude most CPU work and presentation.

The optimization groups matching opaque geometry during multi-floor navigation, checks vertex streams and avoids unchanged instance uploads. It restores source meshes after the draw for picking and editing. Captures use original geometry. No resolution, AO, shadow resolution or sample budget was reduced for the comparison.

WebGPU checks covered toggling ambient occlusion, selecting and dragging the bathtub, PNG capture, retaining the edit after simulated device loss and fallback when the adapter was unavailable. Physical device removal and other GPUs were not tested.

## Warm navigation

After one instrumented orbit per mode, three more orbits ran without draw counters or GPU timestamp queries. Batched ran first. Each entry shows median / p95 in ms.

| Three floors | Repeat 1 | Repeat 2 | Repeat 3 | Median of runs |
| --- | ---: | ---: | ---: | ---: |
| Individual | 37.8 / 58.2 | 29.3 / 47.3 | 30.6 / 40.6 | 30.6 / 47.3 |
| Batched | 30.1 / 77.5 | 21.9 / 55.7 | 28.0 / 53.2 | 28.0 / 55.7 |

Typical frame intervals fell 8.5%, while p95 rose 17.8%. Stutters remain open. The tests preserve quality settings and geometry counts. They do not prove pixel parity in every moving view. Profile long main-thread tasks and GPU submission waits on a second device before treating this as a general performance win.

[Raw measurements](measurements.json) include the initial experiment (rev-stack), revised comparison (rev-pair), warm runs (rev-repeat), WebGL (rev-base-gl and rev-final-gl) and WebGPU bathroom (rev-baseline and rev-verify). Run scripts/profile-workspace-render.cjs with PROFILE_DEV, PROFILE_HARDWARE, PROFILE_PHASE3 and PROFILE_GPU_BUILDING set to true and PROFILE_EXTRA_ORBITS set to 3 for the repeat test. The fixture requires the local verification-campus audit document.
