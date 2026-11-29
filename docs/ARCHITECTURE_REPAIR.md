Door and roof review / repair
=============================

Shared rectangular room boundaries now derive both wall cuts from one saved opening. The neighboring wall receives a transient projection; only the canonical opening renders a door or window. Saved opening IDs and room geometry stay unchanged.

Pocket and single sliding doors render a full closed leaf and animate from their saved `isOpen` state. Sliding tracks use opening-center coordinates, with the top rail at the opening head and the bottom rail at the sill. Quad doors no longer apply the panel center offset twice when opened.

The editor's Review & repair panel continuously checks all floors for inaccessible rectangular rooms, missing door states, hidden configured roofs and roof sections with missing host floors. Apply safe repairs normalizes legacy door states and reveals configured roofs in the draft; Save Floor Plan persists changes. Missing doors and invalid roof hosts require a design decision and remain visible. Cutaway and X-Ray intentionally omit roofs.

MCP uses the same architectural checks. `preview_workspace_repairs` now returns every supported repair proposal, including door state, roof visibility and existing furniture-height suggestions, rather than discarding all but outdoor repairs. `auto_repair` performs deterministic door-state / roof-visibility normalization and existing outdoor trimming. Door-only repair batches bypass design completion so unrelated finishes remain unchanged. New `update_opening` fields: `is_open` and `open_amount`.

Validation: production build and TypeScript pass; 162 editor tests, 222 MCP tests and 18 snapshots pass (one MCP test skipped). Native WebGL regression verifies both upper shared doorways have zero wall intersections through their openings, exactly one canonical door each, rails below the upper ceiling, live review and safe repair, red roof exterior, roof controls and cutaway. Local root integration additionally passes TypeScript and all 18 new architecture / roof tests; unrelated legacy quota tests still expect the old paid limits.
