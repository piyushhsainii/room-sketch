# Roof audit and implementation plan

The reference is a two-storey cream Japanese house with red intersecting gables and lower roof wings. Interior layout and dimensions are inferred.

## Audit

- RoofConfig declares none, flat, gable, hip and shed, but BuildingRoof only renders flat roofs.
- Only the highest storey gets a roof; exposed lower wings are omitted.
- The document hook saves roof settings, but there are no editor controls or MCP roof operations.
- Completion substitutes a flat roof. Requirement checking, schematic previews and server GLB exports do not support pitched roofs.
- Unrelated user changes exist in the main workspace. Work is isolated on codex/roof-system, based on the newer production MCP branch codex/workspace-readiness.

## Plan

1. Add validated settings and rectangular compound sections tied to floors, preserving legacy documents. Support flat, gable, hip and shed, pitch in degrees, ridge direction, overhang, thickness, material, color and parapets.
2. Share pure geometry between editor, previews and exports. Clip around upper-floor footprints and intersecting sections; provide gable infill and fascia.
3. Add live editor controls for whole roofs and per-floor sections.
4. Expose revision-safe set_roof through MCP, schema discovery, requirement evidence and guidance.
5. Verify geometry, persistence, invalid input, previews, exports and the reference build, then run regression tests, TypeScript and a production build.
6. Build the house with compound red gables and verify a private saved revision. The hosted MCP needs deployment before accepting roof operations.

## Limits

Rectangular sections cover common residential roof forms. Curved roofs and structural engineering are outside this change. Characters, utility infrastructure and exact mature trees are outside the house model.

## Implementation and verification

Implemented editor controls, four roof forms, per-floor compound sections, automatic lower-wing coverage, polygon footprint clipping, infill, fascia, flat parapets, material textures, camera bounds, revision persistence and floor deletion cleanup. Added MCP set_roof, roof material search, capability/schema discovery, geometry-backed requirement checks, full-building exterior previews, share-view support and portable GLB roof meshes.

The reference build contains nine rooms, two floors and six red gabled sections. Its inferred interior and planter/railing approximations are recorded in the build brief. The MCP workspace engine reports ready=true, no findings and no unresolved requirements. A reproducible input is stored at examples/doraemon-house.build.json; generate local artifacts with node mcp/scripts/build-workspace-artifacts.cjs.

Validation: 154 editor tests and 213 MCP tests passed; 18 snapshots passed, one optional test skipped. TypeScript, focused ESLint, production compilation and headless Chrome roof-control/WebGL checks passed. Browser fixtures are removed after testing and their isolated profile is ignored by Git.

Deployment is a fast-forward from production commit 12ecf4781d3f20fbc12a384337dea18bec67ae56. After release, use preview_workspace_build, inspect its image/findings, save_workspace_build and get_project to persist and verify the private house; local artifacts alone do not constitute a hosted save.
