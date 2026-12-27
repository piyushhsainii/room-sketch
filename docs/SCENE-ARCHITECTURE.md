# RoomSketch scene architecture

RoomSketch stores editable floor plans and lighting settings. The editor builds a Three.js scene from them. Standard uses WebGL rasterization and Photorealistic uses progressive WebGL path tracing. The reference bathtub now uses signed distance fields (SDFs) to generate a mesh. The opt-in [WebGPU editor](RENDERING-PHASE-2-AUDIT.md#live-webgpu-editor-verification) draws the same editable model and camera.

## Current data flow

~~~mermaid
flowchart TD
    A[ProjectFloorPlan + SceneConfig + revision] --> B[EditorPreview]
    B --> C[ResilientCanvas and ScenePreparation]
    C --> D[Scene3D]
    D --> E[Rooms, walls, glazing and openings]
    D --> F[Furniture meshes and GLBs]
    E --> G[Geometry and PBR materials]
    F --> G
    G --> H[Standard WebGL]
    G --> I[Snapshot for WebGLPathTracer]
    D --> J[Sun and fixture lights]
    J --> H
    J --> I
    K[Window fill and planar mirror] --> H
    H --> L[PreviewEffects or direct draw]
    L --> M[Viewport, snapshots and creator frames]
    I --> N[Progressive photorealistic preview]
~~~

## Ownership and change points

Paths below are relative to [components/workspace](../components/workspace/).

| Responsibility | Implementation | Contract |
| --- | --- | --- |
| Persistence | [Project creation](../app/api/projects/route.ts), lib/floor-data.ts, lib/scene-config.ts | Store floors, room IDs, openings, material IDs, saved views and scene lighting. Keep device preferences in hooks/useSceneQuality.ts and hooks/useVisualSettings.ts. |
| Editor lifecycle | EditorPreview.tsx, ResilientCanvas.tsx, ScenePreparation.tsx | Prepare assets and shader batches before drawing. Suspend hidden previews. Restore the demand loop after preparation and reduce quality after context loss. |
| Geometry | 3DScene.tsx, 3dRoom.tsx, objects/window-variant3d.tsx, mesh/ReferenceFurnitureMesh.tsx | Floor coordinates use metres on X/Z with Y up. Room origins are northwest corners. Furniture positions are centres. Editor rotations use radians and connector operations use degrees. Apply floor elevation once. |
| Surfaces | lib/constants.tsx, objects/wallmat.tsx, texture/subway-maps.ts, PreviewGlassMaterial.tsx | Material IDs resolve to appearance. Color uses sRGB. Normals and roughness are data. Tile maps share sources and use per-face transforms. Glass retains tracing parameters. |
| Lighting | DaylightEnvironment.tsx, lib/daylight.ts, SceneShadowCache.tsx | Cache the environment and sun shadows. Approximate daylight in supported rectangular rooms on the active floor. Balanced admits two window lights and High four. |
| Main draw | lib/scene-render-guard.ts, lib/lights/containment-shader.ts | The default framebuffer and RoomSketch.Beauty trigger light preparation and containment. Auxiliary passes must avoid restarting preparation. |
| Reflections and effects | MirrorLighting.tsx, PreviewEffects.tsx, lib/preview-effects.ts, lib/preview-shaders.ts | Select one visible mirror per view. Render a linear HDR target with depth, then optional ambient occlusion, highlight extraction and metering. Composite with ACES and encode once. Performance and unsupported float targets use direct rendering. |
| Progressive preview | PhotorealisticPreview.tsx | Clone eligible visible meshes and lights, restore glass, exclude preview daylight, build the acceleration structure and accumulate samples. The current limits are four bounces, 192 samples and a 1080 px long edge. |

When a material changes, verify both the standard material and the tracer clone. When adding a pass, preserve the caller's render target, release GPU resources on teardown and test a still camera independent of the orbit camera. Keep selection guides out of exported views.

## Proposed hybrid architecture

~~~mermaid
flowchart TD
    A[Editable RoomSketch scene] --> B[Meshes, appliances, decor, imported GLBs]
    A --> C[SDF tub sections · future arches and counters]
    C --> D[Generate mesh, normals, UVs and bounds]
    B --> E[Shared geometry and PBR definitions]
    D --> E
    E --> F[Renderer selection]
    F --> G[Standard · WebGL]
    F -. optional editor .-> H[Realistic · WebGPU]
    F --> I[Cinematic · existing WebGL path tracer]
~~~

Realistic and Cinematic are proposed labels. Keep Performance, Balanced and High as device budgets. Start with a mesh conversion boundary for SDFs so picking, collision checks, export and tracing can consume the same geometry. Keep the WebGL path available throughout the [Phase 2 audit](RENDERING-PHASE-2-AUDIT.md).
