# Materials and surface detail

[Phase 3 plan](README.md) · Proposed owner — Materials engineer and artist

**Visual target** — At arm’s length, grout should look recessed, glazed tiles should carry broken highlights and the brass tap should read differently from the porcelain basin.

## Current behavior and risk

The subway generator already supplies color, normal and roughness maps. High adds a clearcoat lobe for glossy tiles. Procedural and imported materials follow different paths. A second coat on every surface would increase shader cost and can make wood and grout look wet.

[subway-maps.ts](../../components/workspace/texture/subway-maps.ts) · [subway-catalog.ts](../../components/workspace/texture/subway-catalog.ts) · [materials-registry.ts](../../components/workspace/texture/materials-registry.ts) · [wallmat.tsx](../../components/workspace/objects/wallmat.tsx) · [ReferenceFurnitureMesh.tsx](../../components/workspace/mesh/ReferenceFurnitureMesh.tsx)

## Recommended approach

Calibrate four material families before expanding the catalog. Prefer physical texture scale, correct color spaces and roughness variation. Add geometric displacement only where a silhouette comparison justifies more triangles.

**Dependencies** — 07 residency counters and a fixed neutral light

## Implementation sequence

1. Inventory the tile, ceramic, oak and brass materials. Record their texture dimensions, repeat units, UV orientation, linear roughness range, metallic values and shader variants. Decode base color as sRGB and data maps as linear.

2. Create a shared material profile keyed by existing catalog ID. Give tile a grout mask, porcelain smooth highlights, oak grain-aligned normals and brass a metal response. Preserve user colors and imported GLB overrides.

3. Generate deterministic variations per tile or plank from world coordinates. Continue UVs above and beside cutouts. Pack compatible scalar maps only when resolutions, wrapping and UV transforms match.

4. Cache by profile, scale, seed and resolution. Reuse source images across instances and release GPU allocations after the last consumer. Load close-up maps only when the projected footprint warrants them.

## Editor experience

Keep material thumbnails and names stable. Show finish choices only when supported. Provide one-click reset and undo. Use the same swatch in the picker and viewport under a documented neutral light.

## Proposed performance limits

0.5 ms settled. Initial incremental map residency capped at 16 MiB per visible room within the shared pool. A 1024² RGBA8 texture with mipmaps costs about 5.33 MiB.

The [shared release gates](README.md#shared-release-gates) take precedence when effects run together.

## Verification and acceptance

1. Capture a tile corner across a window return at 0.5 m, 2 m and 5 m. Pan slowly and check texture continuity and shimmer. Require grout alignment within one texel at a shared seam.

2. Use identical light and camera for gloss, satin and matte. Confirm reviewers can identify the finish in at least four of five shuffled pairs. Inspect the grazing highlight on brass and the tub rim.

3. Repeat a finish swap and undo ten times. Verify the original catalog ID and tint survive reload and texture count stabilizes. Check the low tier with a failed normal-map request.

## Rollback

Fall back to the existing catalog profile or base color for missing resources. Disable only the affected optional map or coat.

[All audits](README.md) · [Mirrors and glossy reflections](03-reflections.md)
