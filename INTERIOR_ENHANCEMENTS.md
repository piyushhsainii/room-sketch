# Floor plan editor enhancement pass

## Audit

The editor stores rectangular rooms, line walls and polygons, openings, furniture, fixtures, and outdoor objects by floor. `2dDraw.tsx` draws to Canvas 2D. `3DScene.tsx` and `FloorGeometry.tsx` assemble the React Three Fiber preview. Room and wall renderers look up finishes in the shared material registry. The texture loader fetches albedo, normal and roughness maps on demand. The preview already used directional sunlight, an environment map, a ground platform, and fixture lighting.

**Display** toggled furniture and labels, exposed scene quality and project tools, and listed grid and annotations as informational rows. **Views** applied presets and managed saved cameras. **Walk Mode** entered first-person navigation. **Interactive** enabled 3D selection and manipulation. The bottom dock opened **Floor View**, **Properties**, **Scene**, and **Sun & Lighting**. The editor stored a roof configuration, but the preview had no building roof renderer or wall visibility override.

`mcp/server.ts` registers the MCP tools. `preview_changes` returns the proposed scene, diagnostics, and provisional entity references. `apply_changes` returns the saved revision and change receipt. `get_preview` returns a schematic SVG. MCP supported explicit room materials, opening variants, signs, fixtures, sidewalks, and umbrellas. Automatic finish validation, roof rendering, and frontage layout were missing.

## Changelog and review order

| Workstream | Changes | Main entry points |
| --- | --- | --- |
| Design completion | Optional brief on MCP preview and apply. Fills missing finishes, roof and lighting, and records changes in the receipt. | `mcp/design-completion.ts`, `mcp/server.ts`, `mcp/design-guidance.ts`, `mcp/catalog.ts`, `design-profile.ts` |
| Outdoor | Outdoor catalog entries, frontage seating with a clear access lane, host-relative attachments, and snap guides. | `outdoor-constants.ts`, `outdoor-anchors.ts`, `outdoor-details.tsx`, `FloorGeometry.tsx` |
| Plan clarity | Clean and Detailed views, room-first labels, furniture counts, selectable fixture labels, and faint floor underlays. | `2dDraw.tsx`, `FloorPlanEditor.tsx`, `Tools/GroupComponent.tsx` |
| 3D finish and lighting | Material-backed facade and ground, flat roof, trim, ceilings, emissive pendant shades, local environment lighting, and quality-dependent shadows. | `3DScene.tsx`, `EditorPreview.tsx`, `building-shell.tsx`, `lights-mesh.tsx` |
| Inspection | Solid, Cutaway and X-Ray, floor visibility and isolation, spacing, camera presets, coachmark, and keyboard controls. | `InspectionToolbar.tsx`, `inspection-wall.tsx`, `3dRoom.tsx`, `line-walls-3d.tsx` |
| Regression | Completion, entrance clearance, and anchor round-trip tests, plus MCP preview/apply assertions. | `mcp/tests/design-completion.test.ts`, `mcp/tests/protocol.test.ts` |

## Optional fields and defaults

| Location | Field | Default |
| --- | --- | --- |
| MCP preview and apply | `design_brief` with a required `brief` when provided and optional `building_type`, `style`, `mood`, `palette`, and `outdoor` | New builds infer defaults from optional `request_text` or project and room names. Ordinary edits fill missing finishes and retain the existing layout and fixtures. |
| Project | `styleProfile`, written as `style_profile` in scene JSON | Absent on legacy projects. |
| Roof | `parapet` | Zero when absent. Completion defaults to a flat roof with a 0.18 m parapet. |
| Room render settings | `baseboardColor` and `ceilingColor` | Legacy appearance when absent. The scene JSON adapter also preserves exterior material and wall overrides. |
| Outdoor object | `anchor` and `tilt` | Free placement and level canopy. Missing hosts fall back to stored placement. MCP tilt uses degrees and the editor stores radians. |
| Derived scene JSON | Room door and window IDs | Legacy payloads generate stable IDs from floor, room and opening order. New payloads retain IDs so opening attachments survive conversion. |

Geometry editing, active floor switching, the persistence protocol, and MCP authentication and transport use their existing entry points. Inspection floor overrides are local to the preview. The roof layer renders flat roofs. The completion adapter checks frontage clearance against the drawn plan and skips automatic seating if it finds no clear bay.

Representative plan colors meet the intended contrast targets on the light plan background. Room names measure 15.1:1, wall strokes 6.6:1, door swing strokes 5.7:1, window strokes 5.4:1, and the terrace outline 3.5:1 against its own fill.

## Extend the libraries

- **Materials.** Register the finish in `components/workspace/lib/constants.tsx` with its surface domains, roughness, and repeat scale. Use seamless albedo, OpenGL tangent-space normal, and linear roughness maps, typically at 1K. Check repeat scale on a wall and a floor. MCP exposes registered materials by domain and account plan. Update the curated defaults in `mcp/design-completion.ts` to use a new finish automatically.
- **Outdoor objects.** Add an ID, label, and footprint in metres in `outdoor-constants.ts`. Mark ground zones as flat. Add a toolbox icon in `constants.tsx`, the model in `mesh/outdoor-details.tsx`, and catalog guidance in `mcp/catalog.ts`. For mounted objects, define compatible hosts and offsets in `outdoor-anchors.ts` and the MCP validator. Check both views and the scene JSON round trip.

## Follow-up verification

| Task | Already present | Follow-up |
| --- | --- | --- |
| 1. MCP completion | Brief parsing and finish generation in `mcp/design-completion.ts`. | `mcp/server.ts` now invokes completion on new builds and when existing entities lack finishes. Optional `request_text` and project or room names supply default context. `mcp/design-guidance.ts` asks for material, exterior, outdoor and lighting intent. |
| 2. Receipts | An unbuildable terrace already produced a text note. | `mcp/design-completion.ts` and `mcp/server.ts` return structured items and reasons in both preview and apply receipts. The protocol test checks matching no-brief receipts and replay. |
| 3. Legacy compatibility | Canonical opening IDs and umbrella tilt already survived scene serialization. | `lib/workspace/floorPlanConvertor.ts` now generates stable IDs for missing legacy door and window IDs. `mcp/tests/legacy-finishes.test.ts` checks multiple loads, unique IDs, and tilt through the MCP and editor round trip. |
| 4. 3D finish and lighting | High-quality contact shadows, ceiling-length pendant cords, emissive pendant shades, and registry-backed facade, roof and furniture finishes. | `components/workspace/EditorPreview.tsx` and `components/workspace/3DScene.tsx` soften legacy previews. Designed windows use registered charcoal powder coat through `objects/window-variant3d.tsx`. Existing window finishes remain intact on legacy projects. |
| 5. Plan clarity | Canvas label prioritization, grouped counts, a 52 px shortcut-labelled tool rail, and faint label-free floor underlays. | `components/workspace/lib/furniture-constants.ts` and `components/workspace/2dDraw.tsx` darken low-contrast fills and use an opaque selected fill. `components/workspace/tests/furniture-contrast.test.ts` verifies every fill against both the canvas and a darker room background. |
| 6. Inspection UX | Solid, Cutaway and X-Ray controls, X shortcut, coachmark, Exit X-Ray, Hide walls nudge, reduced-motion transitions and Edit in 3D label. | `components/ui/FloatingDock.tsx` and `components/workspace/FloorPlanEditor.tsx` add tooltips and Alt+1 through Alt+4 for Floor View, Properties, Scene and Sun & Lighting. |
| 7. Tests and evidence | Manual smoke checks and initial café captures. | `scripts/inspection-ui.mjs` verifies one- and two-floor views, visibility and isolation, reduced motion, shortcuts, touch, the first-use coachmark, the selection nudge, and Clean label collision bounds. `scripts/run-inspection-ui.ps1` starts and cleans up a local fixture. |

I read the three saved projects through MCP and opened First Pour Coffee House in the local editor. The live office editor stayed on its load screen, and the third live preview did not complete. The connector summary did not include roof configuration. The three legacy screenshot pairs therefore come from local legacy payloads, including one with a visible flat roof and registered roof texture. The studio and office retain their layouts and materials with softer lighting. The stored-roof fixture retains the same roof outline, parapet, and texture.

Screenshots in [the evidence folder](artifacts/interior-follow-up/) cover the café exterior, interior lighting, Clean plan, Cutaway, two-floor X-Ray and the legacy fixtures. The browser runner can regenerate the current evidence with `scripts/run-inspection-ui.ps1 -Capture after -Fps` from the repository root on Windows with Chrome installed.

The lowest furniture fill contrast is **3.35:1** against the canvas and **3.03:1** against a darker room surface. Clean view rendered zero overlapping label boxes on the café fixture, which contains three base cabinets and two pendants. The two-floor test also checked that the upper-floor name did not appear in the active ground-floor plan.

The two-floor café submitted **3.6 FPS on Low**, **2.9 FPS on Medium**, and **5.0 FPS on High** in headless Chromium with SwiftShader at 1440 × 900 and a device pixel ratio of 1. Each preset used a fresh WebGL renderer and a four-second sample. These short software-rendered samples do not establish a hardware performance ranking.

The repository suite passed 103 tests. The MCP suite passed 36 tests and seven database checks. The browser suite passed the one-floor and two-floor interaction checks.

The pass leaves the geometry model, persistence protocol, active-floor switching, MCP authentication and transport, and pitched roofs alone. Only flat roofs render.
