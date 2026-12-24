# RoomSketch rendering · Phase 1

See the [scene architecture](SCENE-ARCHITECTURE.md) and [Phase 2 audit](RENDERING-PHASE-2-AUDIT.md). To reproduce the historical layout below, also set `PROFILE_ORIGINAL_LAYOUT=true`. The default bathroom now follows the larger dashboard layout.

Open **Display options → Scene Quality → High → Lighting & camera**. The controls apply to the standard 3D view on this device. For the wall finish, choose **Subway · emerald** and select gloss, staggered and 200 × 100 mm.

## Plan and result

1. Establish a baseline with the original renderer at `e862fcf` and fixed review cameras.
2. Upgrade daylight, surfaces and reflections in parallel. Integrate the effects into the editor, snapshots and review camera.
3. Compare identical camera positions, inspect the window and mirror, then measure orbit performance on the bathroom and larger buildings.

| Original | Phase 1 |
| --- | --- |
| ![Painted bathroom before](rendering-phase1/before.jpg) | ![Glazed bathroom after](rendering-phase1/after.jpg) |

The mirror now shows the opposite wall and window. Both panes admit light after replacing solid sash panels with hollow frames. The tile edges, grout and broad highlights give the wall visible depth. The new view uses glazed tile in place of emerald paint, so this comparison includes a finish change. Room size, camera, fixtures and sun settings are unchanged.

Very dark pixels (grayscale below 25 out of 255) fell from 53.4% to 9.6% of the bathroom image. This measures shadow visibility and the change in finish. It cannot quantify realism.

## What changed

- A cached procedural HDR environment follows weather and time of day. A fitted sun shadow map and window area lights add directional shading. The preview limits window fill to two openings on Balanced and four on High in supported rectangular rooms on the active floor. The path tracer excludes this extra fill.
- Three shared surface maps supply color, bevel normals and roughness for each of 32 tile combinations. Grout is fixed at 3 mm. Walnut, ceramic, brass, marble and door finishes also changed.
- One visible supported mirror receives a cached planar reflection. High adds glass coatings and selected shower transmission. Movement can lower reflection resolution, occlusion samples and internal pixel count. Performance skips the post-processing pipeline.
- The standard view combines depth-based contact shading, quarter-resolution bloom, four color profiles and manual or automatic exposure. Auto exposure is optional and uses a bounded GPU brightness estimate.

## Orbit benchmark

Frame intervals in milliseconds, lower is better. One local development run per case in headless Chrome at 900 × 620, pixel ratio 1, NVIDIA GTX 1050 Ti. The pictures use an eye-level camera. Timing uses the benchmark's moving overview camera.

| Scene | Median before → after | 95th percentile before → after | Mean draws before → after |
| --- | ---: | ---: | ---: |
| Bathroom · High | 6.9 → 6.9 | 7.0 → 7.0 | 106 → 186 |
| One floor · Balanced | 13.6 → 13.8 | 14.0 → 14.1 | 696 → 698 |
| Three floors · Balanced | 34.6 → 34.7 | 41.2 → 41.7 | 2,120 → 2,122 |

The mirror adds a reflected scene draw, so similar frame intervals still come with higher GPU work. The three-floor scene remains near 29 FPS at the median. The bathroom was measured again after adjusting still-capture mirror resolution. They do not establish performance on mobile, integrated graphics or 4K displays.

**Remaining gap.** The reference has softer bounced light, more detailed fixtures and a more natural exterior. Screen-space shading and window fill approximate indirect illumination. Use the existing photorealistic mode for multi-bounce lighting.

**Verification.** The workspace suite passed 941 tests in 82 suites. The local benchmark uses `scripts/profile-workspace-render.cjs` and its verification-campus source document. Set `PROFILE_BATHROOM=true` for the bathroom and optionally `PROFILE_PAINT=true` for painted walls.
