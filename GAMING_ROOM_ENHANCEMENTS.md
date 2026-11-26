# Gaming room enhancements

## Phase 0 audit

| Task | Existing behavior and location | Gap |
| --- | --- | --- |
| 1. Requirements | `mcp/server.ts` accepts `request_text` and `design_brief`. `mcp/design-completion.ts` returns completion skips. | No per-request requirement checklist or final status in receipts. |
| 2. Custom assets | `components/workspace/lib/custom-furniture.ts` builds deterministic embedded GLBs from boxes and cylinders. `mcp/server.ts` exposes an exporter and `mcp/document.ts` persists inline assemblies. | No durable proposal approval, full primitive DSL, reusable project registry, or cached registered GLB render path. |
| 3. Gaming catalog | `components/workspace/mesh/furniture-model-registry.ts` has general furniture. `public/models` contains rug files that MCP cannot place. | Gaming equipment and rug variants are missing from the MCP catalog. |
| 4. Lighting | `mcp/document.ts`, `PropsPanel.tsx`, and `mesh/lights-mesh.tsx` support static fixture color, intensity and wall/point placement. | No RGB modes, mood presets, or indoor hosts. |
| 5. Surfaces | `components/workspace/lib/constants.tsx` registers mapped tile textures. `mcp/design-completion.ts` fills blank finishes and `mesh/building-shell.tsx` renders skirting and ceilings. | No gaming-room defaults, finishable rug layer, or window treatment by archetype. |
| 6. Layout | `mcp/design-completion.ts` checks frontage and lighting. `components/workspace/lib/outdoor-anchors.ts` has host-relative transforms. | No gaming zone planner or indoor host-relative adapters. |
| 7. Readability | `components/workspace/2dDraw.tsx` and `FloorPlanEditor.tsx` implement Clean and Detailed plans, priority labels and room chips. | Gaming/custom footprints and RGB sources need distinct visual cues. |
| 8. Verification | `mcp/document.ts` validates geometry, `mcp/design-completion.ts` checks finishes, and `mcp/preview.ts` draws schematic SVG. | No requirement/zone verification or material-aware SVG. |
