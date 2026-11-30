# MCP floor plan reconstruction audit

Date: 30 November 2026

The reconstruction failed at architectural interpretation and connectivity, even though it eventually passed the tool's blocking layout checks. Repeated argument failures made the run expensive, but fixing those failures alone would still produce the wrong house. The main defect is that rooms, physical walls, openings, stair approaches, and reference evidence are not verified as one consistent model.

This audit covers the preceding conversation's tool responses, the user's reference and editor screenshot, a fresh read of the saved project, a read-only route preview, and local source inspection. It does not represent an export of production HTTP/server logs. No application code or saved project was changed during the audit.

Project: dacc3a90-dcd1-4535-8a88-36f99a347c43. Verified revision: 961f5b8d-023d-42ca-8231-9c0fc48d93aa. Machine-readable measurements and opening IDs are in [evidence.json](../artifacts/mcp-reference-audit/evidence.json).

## Confirmed findings

### P0 Overlapping walls leave false partitions across intended passages

The saved project contains 15 positive-length overlaps between rectangular room boundaries and separately created wall segments. These are overlapping representations of shared boundaries; not every overlap is necessarily erroneous. The critical examples have an opening on the rectangular wall and no opening on the overlapping polygon segment.

| Boundary | Overlap | Rectangular opening | Polygon segment opening |
| --- | ---: | ---: | --- |
| Ground stair hall east | 2.5 m | 1.4 m passage | None |
| Ground foyer north | 2.5 m | 1.6 m passage | None |
| Ground foyer east | 2.9 m | 1.5 m passage | None |
| First floor stair landing east | 2.5 m | 1.5 m passage | None |

The L-shaped Living & Dining polygon creates solid perimeter segments. Those segments overlap the foyer and stair hall walls created by add_room. The saved opening belongs to the rectangular room, while the overlapping line wall remains solid. This explains the false walls after entry and beside the stairs shown in the screenshot.

Source evidence:

- [.release/roof-system/mcp/polygon-editing.ts](../.release/roof-system/mcp/polygon-editing.ts): add_polygon_room deduplicates existing line segments by matching node pairs; it does not reconcile rectangular room walls or split partially overlapping spans.
- [.release/roof-system/components/workspace/lib/shared-openings.ts](../.release/roof-system/components/workspace/lib/shared-openings.ts): roomOpenings projects openings between rectangular rooms and skips segment-hosted openings. It does not unify rectangular and polygon walls.
- [.release/roof-system/components/workspace/objects/line-walls-3d.tsx](../.release/roof-system/components/workspace/objects/line-walls-3d.tsx): line-wall openings are selected by segmentNodeIds, so the rectangular passage does not cut that segment.

Fix: compile all boundaries into canonical physical walls. Split coincident and partially overlapping spans, attach both adjacent spaces to one wall, and attach each opening to that wall once. Until that exists, reject mixed-wall passages that have an uncut overlapping solid span. Adding matching openings to both representations can be a temporary repair, but is not a durable geometry model.

### P0 The route checker and renderer disagree about openings

A fresh read-only preview against the saved revision returned:

| Route | Clearance | Result |
| --- | ---: | --- |
| Foyer to living | 0.8 m | route_found |
| Foyer to dining | 0.8 m | route_found |
| Dining to stair hall approach | 0.6 m | no_clear_route |

The first two results are misleading as proof of visible passability. In [.release/roof-system/mcp/routes.ts](../.release/roof-system/mcp/routes.ts), doorContains searches all opening frames near each wall without checking that the opening cuts that physical wall. It effectively opens an overlapping polygon wall that remains solid in the 3D renderer.

Fix: navigation, rendering, collision checks, wall measurements, and exports must consume the same compiled wall solid and opening intervals. Add a regression where a rectangular opening overlaps an uncut polygon wall: navigation must remain blocked until the effective wall is actually cut.

### P0 Stair validation accepts containment without usable access

The saved ground-floor U stair has width 2 m, depth 3 m, rotation 90 degrees, and two flights of nine steps. Its source and destination lie inside floor zones, but the sampled route to the selected approach fails even at 0.6 m clearance. This failure does not by itself identify every possible entry path, but it disproves treating the current containment check as evidence of a usable approach.

[.release/roof-system/mcp/stairs.ts](../.release/roof-system/mcp/stairs.ts) checks riser/tread constraints and point containment for entry, exit, and cutout vertices. It does not prove a clear path from the room's doorway to the stair entry, clear landing areas, intermediate wall intersections, or usable headroom.

The architecture review also treats the presence of a stair origin inside a room as a reason not to flag missing access. A floor-to-floor stair link therefore helps satisfy review without proving access to that stair.

Fix: expose computed entry/exit poses, uphill direction, landing polygons, rise, run, and cutout in preview responses. Validate clearance areas and routes to both landings using the actual mesh geometry. Generate entrance-to-stair and stair-to-room checks automatically, rather than relying on optional agent-supplied endpoints.

### P0 Readiness is weaker than reference fidelity

The final build was ready=true with zero blocking findings, while the saved workspace review was needs_review. The original build supplied no requested routes. In workspace-build.ts, routes are optional and an empty route list passes routes.every(...). Architecture review mainly checks whether a rectangular room has any door or passage, rather than whether every occupied space is reachable from the entrance. Polygon spaces are absent from that particular room-access loop.

The initial broad requirements were classified as needs_custom because the matcher primarily recognizes catalog objects and finishes. The agent then replaced them with five floor-scoped double-bed requirements. That was a workflow error: it narrowed the acceptance criteria instead of preserving the architectural requirements. Four upstairs entries could all cite the same pool of upstairs beds; they were not scoped to individual bedrooms.

Fix: use typed requirements for room counts, adjacency, open boundaries, entrance reachability, stair orientation, balcony access, dimensions, materials, and object quantities. Keep stable requirement IDs and source evidence. Changing or dropping a requirement must be explicit in the review diff. Unknown architectural requirements should be unverified, not automatically routed to custom-object creation.

Separate readiness into schema_valid, geometry_valid, circulation_verified, reference_verified, and visual_reviewed. A local collision pass must not imply an exact reconstruction.

### P1 The workflow never created a reference interpretation artifact

The image was interpreted directly into coordinates by the agent. The MCP build received JSON geometry and prose, without an image-linked symbol map, room adjacency graph, dimension calibration, or source-to-entity mapping.

The agent made enclosed rectangular rooms for labeled zones such as Foyer, Dressing, Wash / Passage, and Stair Hall. A zone label does not prove a full-height enclosure. Door arcs, stair arrows, parallel stair treads, open edges, and walls need separate interpretation. The source plan and elevation also contain ambiguities that should remain visible as uncertainty.

Fix: add a reference analysis stage before geometry:

1. Separate the ground plan, first-floor plan, elevation, and annotations into source regions.
2. Identify wall strokes, openings, door swing arcs and hinges, stair treads/arrows, fixtures, and dimension chains.
3. Produce structured spaces, physical boundaries, connections, and stair direction with source coordinates and confidence.
4. Distinguish confirmed dimensions, inferred scale, and unresolved conflicts.
5. Review an overlay of interpreted features on the original image before furnishing.

Vision output should be treated as a hypothesis that geometric and topological checks can challenge. It should not silently become ground truth. A bespoke furniture tool does not solve an uncertain wall or stair symbol.

## Tool failures from this run

The visible conversation contains six hard tool failures in this sequence. Blocked previews that successfully returned findings are a separate class of result.

| Failure | Cause | Improvement |
| --- | --- | --- |
| search_catalog limit=80 | Maximum is 50 | Agent must obey the advertised schema; provide cursor examples and compact summaries |
| First build input | design_brief was a string; requirements used label rather than item | Expose the complete nested build contract |
| Next build input | design_brief.request_text used instead of brief | Return the expected object shape and valid example with the error |
| Material operation | exterior domain combined with a wall side | Schema refinement for allowed field combinations |
| Stair placement | Footprint/approach/arrival containment failed | Return operation ref, source/destination floor, failed points and measured bounds |
| Shortened stair | Run and step count violated tread/riser constraints | Return calculated rise, riser, tread and feasible minimum footprint |

The schema tool lists optional top-level build fields but does not return their complete nested schemas. build_json also hides the useful structure inside a string in the outer MCP schema. Descriptions are inconsistent about origin versus center coordinates: rooms and roof sections use corner coordinates, furniture/outdoor objects use centers, and stairs rotate around the center of an unrotated footprint.

The roof was initially placed using center coordinates and corrected after a preview. The agent also queried an irrelevant bedroom archetype with dimensions larger than the rooms, issued overbroad catalog searches, printed duplicated/oversized responses, and repeatedly guessed payloads instead of validating against an exact contract. These are orchestration problems as well as API ergonomics problems.

Preview findings returned generated UUIDs without a ref-to-entity map. The agent consequently isolated furniture through many one-object previews to identify the offending placements. This is avoidable: every finding should include floor label, operation ref, entity label/type, measured geometry, and a suggested correction. Return all independent validation failures together where possible.

## Preview and deployment gaps

The deployment explicitly reported editor_review_render=false, and exterior requests fell back to schematic images. Those images were useful for massing but did not establish parity with native doors, stair meshes, shared walls, or material rendering. The 2D previews were also visibly obscured by large dark artifacts; their precise rendering cause remains unconfirmed.

Require same-draft native plan, entrance eye-level, and stair approach/arrival captures for final reference verification. Schematic fallback should leave native visual verification unverified. Use source overlays and feature differences, not a single overall image similarity score.

Source synchronization is also a concern. The working root MCP server lacks the atomic workspace build registration present in .release/roof-system, whose implementation matches the observed tool surface. This audit inspected that release snapshot for the deployed build path, but did not verify its deployed commit. Root and release findings must not be conflated. For example, the root observability allowlists omit atomic build tools, while the release allowlists include them.

Return build SHA, protocol version, schema hash, renderer version, and supported review levels in capabilities. Maintain one authoritative implementation and generate deployment artifacts from it.

## Audit logging improvements

Current observability records tool name, HTTP/RPC status, outcome, request ID, and latency. Mutation auditing records write identity and revision metadata. This is insufficient to reconstruct the reasoning and geometry of failed previews. A transport success, rejected schema, blocked layout, unverified reference, and completed commit need separate outcomes.

Record a privacy-conscious build trace with:

- Trace ID, build attempt ID, operation request ID, preview hash, base/saved revision, schema hash, deployed SHA, and parent attempt.
- Error code, validation path, batch/operation index, operation ref, and offending field combination.
- Counts and IDs for blockers, route results, requirement changes, renderer/fallback status, truncation, and latency.
- Normalized geometry/requirements diffs or approved fixture snapshots, with image references and retention controls rather than image bytes or credentials in ordinary logs.
- Stable ref maps across draft edits so diagnostics remain actionable when generated UUIDs change.

Expose paginated findings and a draft inspection endpoint. Preserve retry idempotency for identical writes and issue a new operation request ID for changed writes.

## Prioritized implementation plan

| Priority | Deliverable | Acceptance evidence |
| --- | --- | --- |
| P0 | Reproduction fixture from this saved revision and reference | Captures false foyer/stair partitions and route/render disagreement |
| P0 | Shared physical wall/opening compilation | Rect/rect, rect/polygon, polygon/polygon, partial spans and reversed edges agree in 2D, 3D, navigation and export |
| P0 | Mandatory circulation and stair landing verification | Disconnected entrances, wall-separated rooms and blocked stair landings cannot be marked verified |
| P0 | Typed architectural requirements with immutable source mapping | Removing an adjacency or room requirement cannot silently improve readiness |
| P1 | Complete build schema and actionable diagnostics | Every documented example validates; mixed-domain errors identify refs and valid replacements |
| P1 | Native render review plus reference overlays | Door passages and stairs match the same compiled solids used by checks |
| P1 | Staged reference interpretation tooling | Every inferred wall/opening/stair links to source evidence and confidence |
| P2 | Deployment provenance and correlated traces | An incident can be replayed against the exact deployed schema and geometry implementation |

The recommended call sequence is: inspect capabilities/schema, analyze reference, validate interpretation, compile shell/openings/stairs, verify connectivity, compare source overlays, furnish, inspect native views, save the reviewed revision, then verify the saved result. Most correction work should happen before catalog furnishing.

This audit does not repair the existing house. The first implementation should preserve this failing case as a regression fixture, then fix shared walls and route/render consistency before attempting another full reconstruction.

