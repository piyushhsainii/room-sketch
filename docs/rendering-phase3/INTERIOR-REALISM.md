# Interior realism follow-up

Open a furnished room in **3D → Solid**. Select **High**, enable **Window daylight**, **Daylight bounce (High)** and **Enhanced glass**, and choose a daytime hour. Compare the same view with bounce off. Look across the room at a shaded wall, then inspect the window frame and vanity from close up. The workspace background stays clean.

## What changed

* **Indirect daylight.** Each eligible window estimates the light reflected by four walls, the floor and ceiling. Room finishes override global materials. Surface area, openings, sun direction and surface normals affect the result. WebGL and WebGPU use the existing window lights and visibility samples. This approximation covers rectangular rooms and does not trace arbitrary light paths between objects.
* **Windows.** A continuous recessed profile replaces separate frame pieces. The sash tracks are separated and skylights use glazing. High adds a vertical glass tint that responds to illumination. There is no exterior photograph or additional transmission pass.
* **Materials.** Procedural subway glaze, grout, oak and cloth use repeatable variation baked into existing maps. This adds CPU work on first generation. It leaves artist-supplied maps alone.
* **Geometry.** The built-in commode vanity has a hollow ceramic bowl with a rolled rim, drain and repositioned faucet. The drawer pulls and kitchen cabinet faces have eased edges. The vanity keeps its placement bounds. These changes do not reshape imported models.

## Measurement method

Use the workspace profiler in a disposable development copy. Set PROFILE_DEV and PROFILE_HARDWARE to true. Run with PROFILE_PHASE2 for the WebGL suite. In a fresh shell use PROFILE_PHASE3 and PROFILE_BATHROOM for the WebGPU editor. Use separate output labels and the same bathroom fixture. Compare bathroom.jpg at the fixed camera and on.jpg in the editor.

WebGL reports intervals between animation callbacks for frames that issued draws. WebGPU reports intervals between canvas texture acquisitions. Neither measures GPU execution time. Compare each backend to its own baseline.

## Local results

Chrome on a GTX 1050 Ti, 1920 × 1080, development server. One WebGL run per build. [Before](evidence/interior-gl-baseline-bathroom.jpg) and [after](evidence/interior-gl-updated-bathroom.jpg) show the new bowl and window reveal. The surface and lighting changes are subtle at this distance.

| WebGL scene | Draws per frame | Median ms | P95 ms | Peak live textures |
| --- | ---: | ---: | ---: | ---: |
| High bathroom | 174 → 156 | 7 → 7 | 14 → 14 | 32 → 32 |
| Balanced one floor | 698 → 666 | 6.9 → 6.9 | 7.1 → 7.1 | 40 → 40 |
| Balanced three floors | 1269 → 1165 | 13.8 → 13.8 | 14 → 13.9 | 42 → 42 |

The [baseline](evidence/interior-gl-baseline-profile.json) and [updated](evidence/interior-gl-updated-profile.json) traces show a geometry tradeoff. The bathroom averaged 29,671 → 32,367 triangles. Both three-floor runs refreshed shadows after an edit. Texture counts do not measure VRAM. No mobile or integrated GPU measurements were taken.

### WebGPU editor

High bathroom orbit measured [7.0 / 7.6 ms median / p95](evidence/interior-realism-before-orbit.json) before, [7.8 / 9.2 ms](evidence/interior-realism-updated-orbit.json) after and [7.9 / 9.2 ms](evidence/interior-realism-matched-orbit.json) when repeated with the original benchmark wrapper. Treat the increase as a performance concern. All three idle intervals recorded zero passes. The updated editor produced a 2,392,780-byte PNG, recovered from simulated device loss with the bathtub selected and returned to WebGL when the adapter was unavailable.

The scripted selection and drag sequence also recorded longer p95 submission gaps (53.2 → 114.3 and 125.1 ms). That sequence includes deliberate waits, screenshots and 90 ms spacing between pointer moves. Its timings cannot establish drag latency. Measure continuous dragging separately and isolate lighting, glass and geometry costs before broad rollout.
