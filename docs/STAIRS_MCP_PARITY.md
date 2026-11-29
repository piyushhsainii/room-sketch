Stair and railing MCP parity
===========================

Audit: `add_stair` hard-coded a straight flight and discarded editor railing/tread/skirt options. `update_stair` changed only the tread finish. Catalog search did not expose stairs. Spiral railings ignored the selected style, U-stairs rendered two sides on the same line, L-stairs did not receive custom flight width / landing thickness, and custom tread thickness changed the top-step elevation.

Implementation:

| Capability | Supported values |
| --- | --- |
| Stair type | stairs-straight, stairs-l, stairs-u, stairs-spiral, stairs-ramp, elevator |
| Railing style | baluster, glass, cable, solid-panel, criss-cross |
| Railing side | left, right, both, none; optional perFlight side overrides |
| Treads | closed / floating, thickness, depth, gap |
| Geometry edits | x, z, width, depth, rotation in degrees, destination floor, step counts, L-flight width / landing thickness, U center wall |
| Other config | skirt and tread finish |

Use `search_catalog` with kind `stairs` or `stair_railings`, inspect `get_build_schema` for `add_stair,update_stair`, preview, and save with the preview token. Nested config names match the editor (`postSpacing`, `railingWidth`, `perFlight`, `flightIndex`, `materialId`); top-level geometry names use the existing MCP snake_case convention. Updates preserve stair identity and omitted settings. Old calls still default to straight stairs and existing editor defaults. Finish-only updates preserve legacy geometry without forcing a new floor connection.

Creation / geometry edits validate type-specific runs, risers, turning-flight widths, footprint, approach, destination opening and arrival. The cutout and route footprint rotations now match THREE's rendered heading. Railings retain their height and per-flight placement; cable styles have horizontal wires. Spiral railings use segmented runs of the chosen style. Elevator meshes have no external railings; a spiral has one outer rail. The browser view renders detailed geometry; schematic MCP previews simplify non-straight flights and do not reproduce every railing detail.

House repair: retain the side-aligned 0.85 × 3.8 m footprint and upper-floor connection; reverse the flight to approach from the entrance side; set closed 4 cm oak treads, one glass railing along the aisle, and a skirt at the wall. Retain the existing stair ID, room layout and roof. The hall remains a straight flight because its narrow footprint must leave an aisle.

Validation includes catalog parity against every editor type/style, all six creations and five railing updates, saved-document round trips, invalid configuration rejection, heading / cutout matching, legacy finish behavior, and native WebGL checks of every type/style. The native check measures the top tread at 2.7 m with 4 cm thickness and confirms the entrance-side direction. Tests run serially around WebGL / compiler work to avoid the raster suite's existing timing sensitivity.
