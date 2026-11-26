# MCP scene inspection and previews

Set `MCP_SCENE_INSPECTION=true` and `MCP_RENDER_PREVIEW=true` for the respective tools in production. Both default on in development. Neither requires a database migration. The tools use the authenticated project's read permission.

| Tool | Arguments |
| --- | --- |
| `get_scene` | `project_id`, optional `floor`, `fields`, `cursor`, and `limit` |
| `get_room_summary` | `project_id`, `room_id`, and optional `floor` |
| `check_layout` | `project_id`, optional `floor` and rule names |
| `render_preview` | `project_id`, one to four `views`, optional `floor`, `mode`, `size`, `camera`, `base_revision`, `operations`, `design_brief`, and `request_text` |

`get_scene` returns a revision and `next_cursor`. Pass the same fields and floor with each page and restart if the revision changes. A page is limited to 100 entities and about 24 KB of entity data. `get_room_summary` indicates total counts for bounded lists. Free floor area estimates subtract ground-level furniture footprints. Free wall spans exclude openings.

`check_layout` applies deterministic geometry heuristics. It checks clear widths at openings and small zones, swing overlap, floating items, vertically overlapping furniture, blocked windows, seat clearance, wall intersections, rug alignment, label fit, untextured surfaces, and fixture coverage. Review full circulation and actual clearances in the editor. The issue list is bounded to 100 entries and about 24 KB.

`render_preview` supports `plan_2d`, `iso_3d`, `top_down`, `front`, `cutaway`, `xray`, and `named_camera`. Set `camera` to a saved camera ID or label for `named_camera`. PNG image blocks follow one JSON text block, and `views[].content_index` identifies each image. The largest dimension is 320–1,024 pixels. An image above 360 KiB is retried at reduced resolution when the budget allows, keeping each base64 image below 500 KiB.

A draft render uses the same operation validation and design completion as `preview_changes`. Pass the original operations and brief together with the preview's `base_revision`. A revision conflict asks for a fresh preview. A new floor can be selected by its batch reference. Draft rendering reads the project and plan and returns a transient snapshot. It performs zero project writes.

Preview and apply responses include verification when raster preview is enabled. The report contains capped layout issues, counts of untextured room surfaces, active fixture counts per room, and counts by requirement status. Lighting coverage counts enabled fixtures. It cannot measure illumination on work surfaces.

The renderer uses Sharp in the existing Node route. It rasterizes server-generated SVG and uses orthographic schematic geometry for depth views. Named views use the saved viewing direction and automatically frame the selected floor. The schematic shows furniture footprints, simplified gaming shapes, material colors, and fixture colors. Use the editor for real textures, WebGL effects, photometric lighting, and installed model detail. No browser, GPU, remote fetch, or external worker is required. The renderer aims for a 15-second budget and bounds the SVG and image payloads. When native rasterization fails or exceeds limits, the tool returns a small schematic SVG or points to the saved `get_preview` SVG.

On the local Windows Node 24 host, an 8 × 6 m gaming fixture took 1,124 ms for the first four 768px views after loading application modules and 39–45 ms on five subsequent renders. Process RSS changed from 147 to 182 MiB after the first render. The four raw PNGs ranged from 14 to 56 KiB. A second run during Next.js compilation took 8,021 ms and returned the SVG fallback for one view. Deployed cold-start time and peak memory still require measurement on Vercel.

The 8 × 6 m gaming-room fixture placed the four requested requirements and returned zero layout issues and zero untextured room surfaces. Before and after editor captures and schematic preview images are under `artifacts/gaming-room-acceptance`. To rerun the Chrome WebGL and Canvas captures locally on Windows, run `pwsh -File scripts/run-inspection-ui.ps1 -GamingOnly` from the repository root.
