# Procedural geometry and SDF meshes

[Phase 3 plan](README.md) · Proposed owner — Geometry engineer

**Visual target** — A rounded stone counter, inset basin and brass-edged arch should catch a continuous highlight and remain easy to select and resize.

## Current behavior and risk

The bathtub already samples a signed distance profile into a cached triangle mesh. The current editor, exporters and tracer depend on mesh bounds, normals and transforms. Rebuilding a dense surface on every pointer event would stall editing.

[bath-shell.ts](../../components/workspace/lib/bath-shell.ts) · [reference-furniture.ts](../../components/workspace/lib/reference-furniture.ts) · [ReferenceFurnitureMesh.tsx](../../components/workspace/mesh/ReferenceFurnitureMesh.tsx) · [static-furniture-template.ts](../../components/workspace/lib/static-furniture-template.ts) · [exportgltfobj.ts](../../components/workspace/lib/export/exportgltfobj.ts)

## Recommended approach

Use analytic profiles and extrusions for simple bevels and arches. Use sampled distance fields for blended basins and cutouts. Keep editable parameters in the project and derive meshes locally. Compare each prototype with a conventional beveled mesh at the same silhouette error.

**Dependencies** — 02 UV and material conventions, plus 07 memory accounting

## Implementation sequence

1. Start with a rounded countertop and basin. Define width, depth, thickness, corner and lip radii, cutout clearance and unit conventions. Clamp interdependent radii before tessellation. Give legacy assets their previous geometry by default.

2. Generate a coarse preview from a normalized profile while dragging. Debounce final tessellation and dispatch expensive work to a worker with a revision token. Reject stale responses and release superseded buffers.

3. Preserve sharp boundaries with split normals. Generate UVs in physical units, separate the inner and outer rim and keep material groups stable. Recalculate bounds, tangents and picking geometry after a resize.

4. Cache by normalized dimensions, version and detail tier. Share immutable geometry across duplicates. After the basin passes, extend the generator to arches, then furniture. Treat curved structural walls as a separate geometry migration requiring 2D joins, room detection and opening support.

## Editor experience

Expose radius and thickness in the existing properties panel with units, numeric keyboard input, preview and reset. Keep snapping, undo and object identity intact. Show a specific validation message for an impossible cutout.

## Proposed performance limits

Target under 4 ms main-thread work per drag update, under 200 ms to the final mesh for one asset, and 16 MiB of cached buffers. Use a one-pixel silhouette tolerance at the reference camera.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Test minimum and maximum sizes, near-zero radius, a cutout near an edge, mirrored transforms and 100 repeated basins. Require finite normals, consistent winding, no zero-area triangles and closed edges where the mesh represents a solid.

2. Compare the outline, grazing highlights and UV checker against the control at three distances. Record triangles, draw calls, cache hits, generation time and garbage collection. Reject extra complexity that fails to improve the silhouette or highlight.

3. Select and resize from both renderers, undo, reload and export GLB and OBJ. Re-import and compare dimensions within 1 mm. Check that the fixture still clears adjacent furniture.

## Rollback

Keep the last valid mesh until the replacement is complete. Use the original catalog geometry for unsupported versions and preserve custom parameters for future editing.

[All audits](README.md) · [Adaptive performance and resource management](07-performance.md)
