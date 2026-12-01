# MCP reconstruction repairs and verification

The main app source now contains the atomic workspace build and review features that previously lived in a divergent release snapshot. The compatibility release-build entry point builds the main source tree. Existing authentication and payment-gate behavior is preserved.

## Geometry and access

- Physical wall compilation splits collinear overlaps and projects openings across rectangular and polygon walls, including reversed edges. Perpendicular walls cannot borrow a nearby opening.
- Native rectangular and line-wall renderers use the same opening projection rules. Shared projections cut the wall without creating a second door or window leaf.
- Navigation, schematic wall panels, and GLB wall panels use the shared geometry. Exported doors have real voids; window sills and headers remain solid.
- Architecture review includes polygon spaces and checks connectivity instead of exempting a room merely because it contains a stair origin.
- Automatic entrance and incoming-stair routes check each occupied space. Stair review checks landing areas, approach and arrival clearance, flight/wall intersections, and destination cutout settings.
- An open activity zone can be represented with add_room or update_room wall_type=open, without inventing enclosing partitions.
- Plan previews use integer glyph sizes under a transform, constrain labels, include polygon labels, and show stair footprints and turning paths.

## MCP contract and review workflow

- get_build_schema returns the complete nested build schema and explicit coordinate origins, including corner-based roof sections and center-based furniture.
- Invalid material-domain/side combinations fail before geometry execution. Runtime failures include batch index, operation index, operation name, reference and floor.
- Draft previews expose reference mappings and labeled entities. inspect_workspace_draft paginates entities or findings and rejects stale proposal hashes. Saved workspace review also supports finding pagination.
- Typed requirements cover room counts, direct connections, dimensions, routes, stair direction and exact catalog quantities.
- review_reference_plan accepts source image hashes, normalized symbol coordinates, confidence and calibrated geometry, then returns SVG overlays for comparison with the original images. Reference geometry is compared with the supplied annotations.
- The saved reference manifest and its requirements survive later edits. A weaker furniture checklist cannot replace that manifest.
- Readiness distinguishes schema validity, geometry, circulation, source annotation matching and native visual capture. handoff=reference_verified requires a matching source manifest and a signed receipt for native captures of every occupied floor. Schematic fallback cannot satisfy that receipt.
- Native review includes cutaway, entrance/landing eye-level and exterior captures, with model/texture loading and fallback evidence. The internal review page remains disabled unless MCP_WEBGL_REVIEW=true.

The reference tool validates vision-extracted annotations; it is not an independent OCR service. Inferred/conflicting scale and ambiguous symbols remain visible in review. A captured image is evidence for the caller to inspect, not an automated architectural or building-code certification.

## Logging and deployment provenance

Capabilities expose the build contract, schema hash, build SHA when available and renderer version. Observability recognizes atomic build, draft inspection and reference review calls, distinguishes blocked/unverified results from successful transport, and records bounded geometry counts and hashes. SDK argument errors returned with HTTP 200 are classified as failures. Atomic saves are included in mutation auditing. Ordinary logs do not include source images, credentials or private prose.

## Regression evidence

The original 1,210 sq ft build is preserved in mcp/tests/fixtures/reference-house.build.json. It now fails readiness with explicit route and stair findings even though its original bed checklist passes. It is intentionally kept invalid to prevent reintroducing the false acceptance.

The tests also contain a valid mixed rectangular/polygon layout. Navigation crosses its passage, projected native openings contain the passage, and a Three.js raycast through exported wall solids finds no obstruction. A raycast through the neighboring solid wall still hits it. Additional cases cover reversed/partial/diagonal boundaries, perpendicular-wall phantom passages, blocked versus clear stair landings, scoped architectural requirements, manifest preservation and native-review refusal when the worker is unavailable.

Validation results are stored under artifacts/mcp-reference-audit:

- mcp-tests.json: complete MCP Jest suite, including protocol integration and reconstruction regressions.
- workspace-tests.json: complete workspace Jest suite.
- rendered/reference-house.build: reconstructed document, structured review, plan SVGs/PNGs and cutaway PNGs.
- evidence.json: the original audit measurements and read-only route checks.

The production build, targeted ESLint checks and local SQL tests are also part of verification. Live account revisions and the deployed service have not been changed by this repair task. Native browser capture needs a configured review worker; absence is now an explicit verification gap rather than a schematic substitute.

Final verification on 30 November 2026:

| Check | Result |
| --- | --- |
| MCP Jest suite | 247 passed, 1 optional test skipped; 32 suites and 18 snapshots passed |
| Workspace Jest suite | 191 passed across 25 suites |
| Local SQL and compatibility tests | 19 passed, 1 optional loopback test skipped |
| Production build and TypeScript | Passed |
| Targeted ESLint checks | Passed |
| Built-server HTTP smoke test | Passed outside the network sandbox, using isolated stateless OAuth mode |
| Original reconstruction fixture | Correctly rejected with 23 route/stair blockers instead of accepting its bed checklist |

The built-server smoke test covers MCP authentication/origin boundaries, OAuth discovery and login handoff, documentation, Connections, and the plugin ZIP. Its request handling supports the current consent-page redirect flow and enforces same-origin redirects.
