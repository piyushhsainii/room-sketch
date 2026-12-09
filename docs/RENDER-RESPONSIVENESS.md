# Workspace rendering responsiveness

The Architect launcher is absolutely positioned inside the workspace and its dialog is portaled to the document body. Neither element participates in the editor flex layout. Opening the dialog preserves the canvas bounds; the mobile dialog is clamped to the viewport.

The editor and public/community viewer now use the same progressive preparation pipeline. It commits one room/model batch at a time and yields between commits, warms shaders against the complete scene lighting, reflects shader uniforms and initializes texture uploads before the final view appears. Texture requests are limited to four concurrent loads. The loader remains until preparation, asset loading and the first rendered frame complete. It does not intercept surrounding editor controls.

Materials can be replaced while assets load. Readiness therefore tracks live renderer program objects rather than Three.js compileAsync's mutable material-property polling. Removed programs and lost contexts are handled without leaving a pending preparation promise. Texture versions avoid repeated uploads. The actual renderer entry point checks the committed, visible, camera-layer-filtered light topology. A changed topology defers the draw and prepares both existing batches and shell materials first. The Canvas starts stopped, and only committed preparation state restarts it. This avoids relying on ordering between the outer React tree and the Canvas root.

Normal rendering disables Three.js shader diagnostic info-log queries, which the hardware CPU trace showed synchronizing the NVIDIA driver for about 20 seconds on a stacked-floor shader. NEXT_PUBLIC_DEBUG_SHADERS=1 explicitly enables those diagnostics. Compile readiness checks remain enabled and final shader output is unchanged. Snapshots return no result if their frame was deferred by preparation.

Lighting uniforms no longer rebuild room geometry. Room cutouts and opening lookups are memoized. Procedural wall sources are generated once per material, with independent UV views. Sun controls show their draft immediately, coalesce updates, and invalidate static shadows once rather than restarting a prolonged shadow-render loop. Identical furniture finishes share renderer-owned materials until their final instance releases them; distinct finishes remain isolated. Verbose furniture diagnostics require NEXT_PUBLIC_DEBUG_GLTF=1.

The final geometry, texture sampling, light budgets, antialiasing and material finishes retain the workspace's existing settings. Work scheduling changes do not delete project content. Unrelated pre-existing workspace edits were preserved. No deployment or saved project mutation was performed for this change.

## Changed paths

- Architect: components/live-agent/ArchitectAgentMenu.tsx and ArchitectAgentMenu.module.css.
- Shared renderer: components/workspace/EditorPreview.tsx, ScenePreparation.tsx, WorkspaceLoading.tsx, 3DScene.tsx, FloorGeometry.tsx, SceneShadowCache.tsx.
- Scheduling/resources: components/workspace/lib/scene-work-queue.ts, scene-asset-progress.ts, scene-shader-batches.ts, scene-material-cache.ts, scene-light-topology.ts, scene-render-guard.ts; texture/textureLoader.tsx; objects/wallmat.tsx.
- Controls: components/ui/SunCompassPanel.tsx; components/workspace/hooks/useWorkspaceTransition.ts; the SunScenePanel callback in FloorPlanEditor.tsx.
- Material/identity cleanup: components/workspace/mesh/GLTFFurnitureMesh.tsx, mesh/inspection-wall.tsx, objects/door-variants.tsx.
- Public route: app/share/[token]/shareView.tsx (also used by community projects).
- Regression tests: scene-work-queue.test.ts, scene-shader-batches.test.ts, scene-preparation.test.ts, scene-material-cache.test.ts, scene-light-topology.test.ts, workspace-transition.test.ts.

## Verification

TypeScript and targeted ESLint pass. Twenty-nine targeted tests pass, covering queue ordering/coalescing/disposal, shader program replacement/context loss, texture version reuse, material ownership/isolation, compile batch bounds, late committed-light draw guards, frame-loop ownership, rapid independent control updates, inspection behavior and the existing light budgets.

Browser checks use The Aurelia Estate's two-floor state in an isolated guest draft and the real public community page. The guest test blocks non-read API requests and does not save the fixture. Artifacts and private fixture data remain ignored under artifacts/render-responsiveness. Desktop canvas bounds before/after opening Architect were identical (x=68, width=765.28125 at a 1500px viewport); at 390px the dialog stayed within x=12..364. Opening and closing Architect during preparation responded in 6ms in the isolated browser.

Performance results are recorded separately for forced SwiftShader and the normal NVIDIA GTX 1050 Ti adapter. Cold/warm shader caches and GPU drivers materially affect the numbers; these are local development checks, not production Core Web Vitals or a guarantee of zero long tasks on every GPU.

## Final local measurements

Normal NVIDIA GTX 1050 Ti adapter, isolated Chrome, development build, Aurelia guest fixture. Long tasks are tasks over 50ms; zero means none over that threshold. These measurements include cold driver/cache effects and do not establish production latency.

| Action | Longest task (ms) |
| --- | ---: |
| initial | 1722 |
| cutaway | 116 |
| xray | 90 |
| stacked-full | 3021 |
| sun-enable | 66 |
| sun-night | 108 |

The actual public community page completed with a longest task of 897ms. The final desktop/mobile Architect checks passed with unchanged canvas bounds and no viewport overflow.

Remaining limitation: the cold stacked-full transition still recorded a 3,021ms driver/setup task, reduced from the approximately 20-second task identified in the earlier hardware trace. Rendering now prepares cooperatively with usable surrounding controls, but this implementation does not guarantee a completely stall-free cold WebGL driver on every machine. Forced software rendering remains substantially slower than the physical GPU.
