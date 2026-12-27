# RoomSketch lighting and frame pacing

Compare [eye-level before](../realism/after.jpg) with [eye-level after](after.jpg), or [WebGPU before](../realism/editor-after.jpg) with [WebGPU after](editor-after.jpg). The interior changes are subtle in these wide views. The [three-floor test](three-floors.jpg) starts above the roof and orbits the exterior.

## Interactive editor

| 1920 × 1080 Chrome, GTX 1050 Ti | Prior median / p95 ms | Final median / p95 ms |
| --- | ---: | ---: |
| Three floors, Balanced WebGPU | 28.0 / 55.7 | 19.7 / 38.0 |
| Three floors, Balanced WebGL | 14.0 / 21.0 | 14.0 / 21.0 |
| Bathroom, High WebGPU | 7.7 / 9.3 | 6.9 / 7.3 |
| Bathroom, High WebGL | 7.0 / 13.9 | 7.0 / 14.0 |

These are development editor measurements on one machine. The WebGPU profiler times canvas texture requests during scripted orbits. It measures submission intervals rather than displayed FPS. Three-floor WebGPU results use the median of three warm medians and the median of three warm 95th percentiles. The other rows use one orbit per build. Compare the [prior measurements](../realism/measurements.json) with the [new measurements](measurements.json).

The new WebGPU graph skips the RG16F surface attachment when screen-space reflections are inactive, saving approximately 7.9 MiB of attachment storage at 1080p. High still uses both roughness and metalness for reflections. Two matched runs with memory sampling recorded 3,222 and 3,186 MiB peak dedicated memory and 1,815 and 1,834 MiB peak shared memory for the entire Chrome GPU process across both paths. These peaks include driver and compositor resources. The small memory difference should not be generalized.

The final comparison (perf-graph) measured 19.7 / 38.0 ms for individual objects and 23.7 / 38.0 ms for batches. Individual objects submit 2,029 draws versus 722. WebGPU defaults to the faster individual path. Its fixed-view JPEG matched the previous individual image byte for byte. The batch differed at 483 decoded pixels. WebGL keeps batching, skips fully covered leaf walls and reuses restoration storage. WebGL retained 134,538 triangles and refreshed shadows after editing.

Timing varied with run order and system load. The earlier perf-reverse comparison measured 30.6 / 50.2 ms individual and 28.1 / 64.8 ms batched. Even the final individual path had one warm p95 of 44.7 ms. Stutters remain possible. The final High bathroom orbit was faster than the earlier finish-gpu run of 7.8 / 10.3 ms despite an identical screenshot and unchanged High pass count. No cross-device speedup is established.

## Visual changes

- Daylight uses area-weighted diffuse transfer between walls, ceiling and floor for the second and third bounces. The CPU computes the tint and directional lighting approximation. This does not trace individual furniture occlusion.
- High textured reference models have stronger wood grain normals, veined stone, ceramic glaze variation and brushed hardware roughness. User-selected surface replacements take precedence. The bathroom used 35 WebGL textures, up from 32.
- High stationary WebGPU mirrors can reach 1,280 pixels on the long edge, up from 768. Motion retains its existing scale. Glossy tiles use a stronger and smoother clear coat. Brass roughness varies across the surface.
- In 3D Solid view choose Display → Photorealistic → Cinematic → Fast denoise. The optional mode uses the same 1,920-pixel long edge and seven bounces. It stops at 128 samples and filters the existing linear image with depth and color guidance before tone mapping. Unchecking it allows accumulation to continue to 384. The original full mode remains the default for Cinematic.

The isolated editor checks covered ambient occlusion, selection, dragging, saving PNG, retaining the edit after simulated device loss, unavailable-adapter fallback and five idle seconds with zero new frames. Hardware removal, other GPUs and production deployment were outside this run.

## Cinematic comparison

The [previous full render](../realism/trace-384.png) took 730.674 s. The [new accelerated render](trace-128.png) took 249.849 s including startup, a 65.8% reduction at 1920 × 962. The fixtures share a camera but materials changed. The timing comparison includes a faster shader startup and different system loads.

Two 128-sample runs tested the filter on the updated scene. In 40 × 40 pixel patches centered at normalized wall (0.305, 0.50), floor (0.53, 0.71) and tub (0.623, 0.59) positions, mean absolute grayscale difference from the four adjacent pixels' average fell from 0.70 / 1.99 / 2.74 to 0.09 / 0.39 / 0.39 on a 0–255 scale. This measures local variation, including real texture. Smoothing can soften fine details. Choose 384 samples for detail-critical work. TypeScript and all 991 tests passed.
