Viewport rendering repairs
==========================

Stair openings now subtract cutout triangles from floor / ceiling polygons instead of passing partly out-of-bounds holes to ShapeGeometry. This supports a stair that reaches past the floor's wall inset, boundary notches, overlapping holes and openings that cover a room. The material UV scale and usable landing aisle remain intact. The local scene also passes each source stair's footprint to its ceiling so a ceiling does not cap the opening below the destination floor.

Wall materials refresh their shader program when transparency / depth-write state changes. The Solid shader's opaque alpha define can otherwise remain cached after a direct switch to X-Ray. Opacity-slider changes stay uniform updates. Cutaway / X-Ray inspection materials have mode-specific identities as well.

The existing local Inter font is loaded at the app root, with its variable available to portals and toolbar controls. The fullscreen editor and roof controls use that same font stack, replacing added system-font overrides and avoiding a serif fallback when a generated font family has no loaded face.

Validation: geometric area and raycast tests for edge-crossing, concave, overlapping and covering holes; material-program version tests for Solid / X-Ray / Solid; native WebGL floor and ceiling raycasts in all inspection modes, with a positive aisle hit; direct Solid to X-Ray and Cutaway to X-Ray transitions; and a browser FontFace check confirming Inter is active and loaded. These focused checks also pass against the running local editor with unrelated furniture assets excluded; the isolated release renderer passes the complete scene / roof / stairs regression.

## Multi-floor navigation performance — December 1, 2026

The main costs were unbounded real-time fixture lights, repeated sun-shadow draws while the camera moved, and physical glass transmission. Three.js renders the opaque scene into an offscreen target for transmission; a glass door or railing can therefore add another building render every frame. The existing environment reflection probe already uses `frames={1}` and was not a continuously recaptured reflection. Initial benchmark instrumentation also included a separate font WebGL renderer; the final measurements below filter to the connected main canvas.

The renderer now budgets real-time fixture lights across the whole visible building: 4 in Performance, 12 in Balanced, and 24 in High. It distributes slots across floors, prioritizing the active floor. All fixture models and their emissive surfaces remain present; this is representative preview lighting rather than an exact solution for every fixture's illumination. Multi-floor previews use one sun shadow, with cached maps during navigation. Object transformations, document edits and asset loads refresh the maps; camera movement and walk mode do not continuously rebuild them.

Full-building glass uses transparency and the cached environment reflection rather than an extra refraction pass. High-quality single-floor views retain physical transmission. Compatible static opaque GLTF leaf meshes are combined once per cached asset, preserving geometry transforms and material slots; glass, mirrored meshes, skinning and morph targets remain independent. Full-building pixel density is capped, and asset progress uses a narrow subscription to avoid rerendering the scene for every loader update. GPU-context recovery switches to Performance quality, backs off retries, cleans up listeners/timers, and stops after two remount attempts instead of repeatedly rebuilding the same expensive scene.

### Controlled production-build results

The isolated review page permits the old rendering policy only when its server explicitly sets `MCP_RENDER_BENCHMARK=true`. Regular editor pages always use the optimized policy. Both comparison runs below use production build `3DJX6J_Y3AKJO9E2T11he`, the same fixture and viewport, and the same software WebGL backend.

| Three-floor measurement | Legacy policy | Optimized policy |
| --- | ---: | ---: |
| Draw calls per rendered frame, average | 5,539.6 | 2,115.8 |
| Real-time point lights | 25 | 12 |
| Offscreen draws per frame after settling | 3,654 | 0 |
| Median sampled rendered-frame interval | 1,194.3 ms | 375.0 ms |

This is a 61.8% reduction in average draw calls and a 3.18× improvement in the median sampled frame interval. The eight-floor synthetic stress case contains 67 spaces, 189 furniture items and 67 fixtures, with 12 real-time lights. It completed with no natural context losses, missing-asset fallbacks or continuing offscreen draws after settling. A deliberate main-canvas context loss recovered with 4 lights and pixel ratio 1; a furniture edit also triggered a fresh shadow render, verifying that caching does not leave shadows permanently stale.

These timings use ANGLE/SwiftShader software rendering, not the user's GPU. They establish a controlled workload improvement, not a 60-FPS guarantee or an unlimited floor count. Geometry work still grows with building size. Fully accurate illumination from hundreds of fixtures would need an additional baked-lightmap or clustered-lighting pipeline. The exact GPU/driver failure from the hosted user's crash was not captured. The changes were deployed on December 1, 2026; see `PRODUCTION_RELEASE_2026_12_01.md` for the rollout record.

### Verification and reproduction

202 workspace tests and 253 MCP tests pass, including 18 MCP snapshots. The production build, TypeScript check, focused policy/recovery lint checks and production HTTP smoke test pass. The earlier raster-preview timeout occurred while a software GPU stress process was running; the complete MCP suite passes with that load stopped.

```powershell
npm run build
$env:PROFILE_FLOORS='1,3'
$env:PROFILE_LEGACY='true'
$env:PROFILE_RECOVERY='false'
node scripts/profile-workspace-render.cjs final-legacy
$env:PROFILE_FLOORS='1,3,8'
$env:PROFILE_LEGACY='false'
$env:PROFILE_RECOVERY='true'
node scripts/profile-workspace-render.cjs final-optimized
```

The benchmark starts an isolated local server and browser, writes no account data, records renderer/backend information and asset fallback evidence, and stops both processes. It requires local process and loopback access. Evidence is in `artifacts/render-performance/final-legacy/profile.json`, `final-optimized/profile.json`, and `verification.json`. The older `baseline/` and `optimized/` runs included font-renderer instrumentation and must not be used for final comparisons. The intermediate `optimized-main-canvas/` run predates the transmission fix.

Engine references: [Three.js shadow rendering](https://threejs.org/manual/pages/shadows.html), [WebGLRenderer transmission target and resolution](https://threejs.org/docs/pages/WebGLRenderer), and [React Three Fiber resource reuse and draw-call guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance).
