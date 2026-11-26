# RoomSketch implementation progress

The starting branch is `codex/mcp-connection-guide` at `01ea752`. The checkout already contains extensive uncommitted MCP, editor, gaming, and OAuth work. Those changes are the implementation baseline. Commit only changes that can be isolated from that baseline.

## Audit

- The persisted document is `projects.floorplan_editor_state`, with legacy `floorPlanState` handled by `migrateToMultiFloor`. `mcp/document-schema.ts` validates loaded documents. The editor state route and `mcp_write_project` compare revisions and write the existing derived scene and workspace config. The MCP RPC also records a receipt atomically. The browser has no revision-history read path.
- `mcp/catalog.ts`, `design-completion.ts`, `design-requirements.ts`, and `design-guidance.ts` already provide registries, finish and furnishing defaults, and a requirement checklist. Material data lives under `components/workspace/lib`. Indoor and outdoor anchor helpers already exist.
- `mcp/handler.ts` exposes stateless Streamable HTTP with a bounded POST body and a 30-second route limit. `mcp/auth.ts` uses a token-derived user, scopes and optional project restriction. `ProjectService` checks account entitlements. The checkout already contains OAuth discovery, PKCE, consent and hashed token support, plus a Supabase migration.
- `mcp/preview.ts` emits schematic SVG. The interactive scene uses R3F and the editor has its own export paths. Existing inspection, RGB, gaming furniture, and 2D presentation changes are under `components/workspace`. Supabase is the durable store. No workspace realtime subscription was found.
- `npm test` checks workspace behavior. `npm run test:mcp` uses the real MCP SDK and embedded PostgreSQL via PGlite. `npm run lint` currently fails because the checkout has no ESLint 9 flat configuration.

## Workstreams and acceptance checks

Merge order follows T1 → T3 → T2 → T5 → T8 → T4 → T9 → T10 → T6 → T7 → T11 → T13 → T12 → T14. OAuth, catalog and inspection have independent audit and implementation work in parallel.

| Status | Workstream | Acceptance checks and dependencies |
| --- | --- | --- |
| [ ] Already existed in part | T1 — Revision flow | Atomic history and receipts, bounded conflict details, move and delete guards, conservative rebase, historical restore and undo |
| [ ] Already existed in part | T3 — OAuth | Discovery, PKCE, durable client registration and rotating tokens, redirect and audience checks, legacy bearer |
| [ ] New | T2 — Editor sync | T1 history feeds revision notifications, safe conflict choices, recovered drafts and version history |
| [ ] Already existed in part | T5 — Catalog | Ranked aliases and metadata, paginated plan-aware results, explicit requirement outcomes |
| [ ] New | T8 — Inspection | Paginated scene, room summary and deterministic layout rules |
| [ ] Already existed in part | T4 — Compatibility | Schema and annotations, additive envelope, connection guide and local script checks |
| [ ] New | T9 — Archetypes | Versioned validated data and intent tools using existing validation and T5 catalog |
| [ ] Already existed in part | T10 — Editor UX | Verify floor and inspection behavior plus 2D/3D visuals and capture evidence |
| [ ] Already existed in part | T6 — Gaming and RGB | Verify built-ins and fill remaining catalog, quality, anchors and controls gaps |
| [ ] Already existed in part | T7 — Custom assets | Existing bounded box/cylinder assemblies are the starting point for an approval-gated asset library |
| [ ] New | T11 — Rendering | Raster preview, size and time limits, and T8 verification with schematic fallback |
| [ ] Already existed in part | T13 — Platform | Durable jobs, scoped access, quotas, audit and observability |
| [ ] Already existed in part | T12 — Evals | CI scenarios, visual and legacy regressions, and privacy-preserving catalog gaps |
| [ ] Already existed in part | T14 — Project tools | Templates, export, versioned resources and guidance that reflects shipped tools |

No production migrations, credential changes, external project writes, or deployments are part of local verification.

## Implementation checkpoint

The following table records the implementation delivered in this checkout. Partial acceptance is explicit. A checked row means the implementation and listed local checks exist, with any remaining portions listed in the final column.

| Workstream | Classification | Files and delivered behavior | Remaining acceptance |
| --- | --- | --- | --- |
| T1 | Extended | `mcp/revisions.ts`, `service.ts`, `document.ts`, `schemas.ts`, `lib/workspace/revision-types.ts` and migration 001 add atomic snapshots, bounded diffs, 24-hour receipts, entity guards, relative moves, history, restore and conservative latest-agent undo. Rebase permits furniture moves across disjoint furniture changes and rejects uncertain reads or completion. | Multi-connection managed PostgreSQL race/load checks and broader safe rebase cases remain. |
| T3 | Extended | `mcp/oauth*.ts`, `app/api/oauth`, existing consent flow, migration 002, OAuth and DB tests. Durable DCR, SSRF-bounded CIMD, exact callback checks, PKCE, one-hour access, rotating refresh, issuer and audience binding. | Hosted Claude/ChatGPT/Codex consent and Vercel protection checks require deployment. |
| T2 | New | `ProjectRevisionControls.tsx`, project page, editor hooks, `editor-drafts.ts`, revision routes and 2D/3D markers. Ten-second polling, dirty banner, conflict dialog, save copy, IndexedDB recovery, history preview and guarded restore. | Automated browser coverage of recovery, copy, restore, keyboard focus and concurrent draft writes remains. Marker removal is immediate after 4.5 seconds, with no fade animation. |
| T5 | Extended | `catalog-search.ts`, catalog tool registrations, `design-requirements.ts`. Ranked aliases, metadata, plan/domain filters, cursor paging, alternatives and per-requirement outcomes. | General natural-language decomposition remains deterministic and approximate. |
| T8 | New | `scene-inspection.ts`, `inspection-tools.ts`, dedicated tests. Paginated scene, room summaries, twelve bounded layout rules. | Clearance, light coverage and free-area calculations are heuristics. |
| T4 | Extended | `tool-response.ts`, schemas, `scripts/compat-check.mjs`, `CONNECTING.md`, `COMPATIBILITY.md`. Additive envelopes retain legacy payload fields, bounded responses and structured errors. | Hosted MCP Inspector and real account verification remain manual. Some schemas retain descriptions without examples. |
| T9 | New | `archetypes/v1.json`, `archetypes.ts` and intent registrations. Nine validated archetypes, dry-run and apply through shared pipelines, style and terrace composition. | Layouts are templates with minimum dimensions. Automated global arrangement and furniture snap guides remain skipped. Other archetypes can report warnings. |
| T10 | Already existed, verified in part | Existing Clean view, contrast tests, inspection toolbar, dock shortcuts, pendant geometry and tier lighting. Browser fixture and screenshots under `artifacts/interior-follow-up` and `artifacts/gaming-room-acceptance`. | Universal zero-label overlap and hardware FPS targets remain unverified. Existing SwiftShader FPS evidence is recorded in INTERIOR_ENHANCEMENTS.md. |
| T6 | Extended | Existing gaming catalog/rugs plus `rgb-lighting.ts`, Properties, light schemas, anchors, renderer and mood tools. Real-light caps 0/4/8 and static, breathing and rainbow modes. | Selective bloom is skipped. Music-reactive remains an inactive placeholder. |
| T7 | Extended | `custom-object-spec.ts`, `custom-object-tools.ts`, browser owner approval, migration 003. Signed proposals, durable approval consumption, immutable versions, archive, placement resolution and deterministic embedded GLB. | DSL supports boxes and cylinders. Additional primitives, full PBR editing and dedicated cached GLTF library UI are skipped. Approved placement embeds its shape for portability. |
| T11 | New | `raster-preview.ts`, `preview-geometry.ts`, `stage-preview.ts`, `verification.ts`. Draft and saved PNG image blocks with bounded Sharp rendering and schematic projection fallbacks. | Remote WebGL rendering is skipped. All remote images identify themselves as schematic. Local editor evidence uses actual WebGL. |
| T13 | Extended | `export-jobs.ts`, `observability.ts`, `mutation-audit.ts`, admin summary and migrations 004/005. Durable export queue with leases, attempt bounds, expiry, per-user active/daily quotas, metadata audit and correlation. | Jobs advance when polled. Render/furnish jobs, mcp:* scope migration and general per-plan request limits are skipped. Existing projects:read/write enforcement and durable per-token limits remain active. Audit collection is best effort after mutation. |
| T12 | Extended | Eighteen archetype/material snapshot scenarios plus negative tests, existing legacy ID/roof/tilt tests, CI workflow and `catalog-gaps.ts` with migration 006. Gap groups retain candidate IDs or keyed hashes, with cookie-authenticated opt-out API. | Dedicated opt-out UI and optional LLM evals skipped. Snapshot baselines cover measured warnings for each template rather than requiring all layouts to be collision free. |
| T14 | Extended | Project template/duplicate/rename/archive tools, five versioned resources, export jobs for JSON/PNG/PDF/DXF/GLB and signed five-minute downloads. Existing DXF exporter is reused. | GLB uses primitive approximations for imported furniture and wall geometry. It omits texture maps, detailed openings and some scene families. PDF is a schematic single-floor plan. |

## Activation and database operations

Apply existing `202611190002_mcp.sql` and `202611230001_mcp_oauth.sql` prerequisites, then these new migrations in order. No migration was run against a production database.

1. `202611260001_project_revisions.sql` creates/backfills history, captures saves in the write transaction, wraps the existing MCP writer and adds 90-day cleanup.
2. `202611260002_mcp_connector_oauth.sql` adds clients, registration rate windows, metadata cache and refresh rotation.
3. `202611260003_mcp_custom_objects.sql` adds owner approvals and versioned procedural assets.
4. `202611260004_mcp_export_jobs.sql` adds durable jobs and claim/cleanup functions.
5. `202611260005_mcp_mutation_audit.sql` adds audit rows and administrator aggregation.
6. `202611260006_mcp_catalog_gaps.sql` adds privacy-preserving demand groups and opt-out preferences.

Schedule the cleanup functions through a trusted database scheduler. Revision snapshots retain 90 days and at least the latest per project. Jobs expire after 24 hours, receipts after 24 hours, and catalog gap records after 90 days. Enable production flags only after their migrations are applied.

The env.example comments list all new flags. They are development-on and production opt-in unless explicitly described otherwise. Set `MCP_AUTO_REBASE=false` in production during rollout.

- Server flags are `MCP_REVISION_HISTORY`, `MCP_AUTO_REBASE`, `MCP_CONNECTOR_OAUTH`, `MCP_CATALOG_SEARCH`, `MCP_SCENE_INSPECTION`, `MCP_ARCHETYPES`, `MCP_RENDER_PREVIEW`, `MCP_TOOL_ENVELOPE`, `MCP_PROJECT_TOOLS`, `MCP_CUSTOM_OBJECTS`, `MCP_EXPORT_JOBS`, `MCP_OBSERVABILITY`, `MCP_MUTATION_AUDIT`, and `MCP_CATALOG_GAPS`.
- Browser flags are `NEXT_PUBLIC_EDITOR_LIVE_SYNC` and `NEXT_PUBLIC_ROOM_RGB`. Next.js embeds these at build time.
- New secrets are `MCP_CUSTOM_PROPOSAL_SECRET`, `MCP_EXPORT_SIGNING_KEY`, and `MCP_CATALOG_GAP_KEY`, each at least 32 bytes. Generate them in deployment secret management. Catalog gaps quietly remain inactive without their key.
- Configure `MCP_OAUTH_REDIRECT_URIS` with the exact ChatGPT callback shown by the connector management screen when needed. Existing `MCP_ENABLED`, public endpoint settings, Supabase settings and `ADMIN_EMAILS` remain required for their corresponding paths.
- Review Vercel deployment protection for `/api/mcp`, `/api/oauth/*`, `/.well-known/*`, consent and signed-download paths. Follow CONNECTING.md for each client.

## Verification and resume notes

Workspace tests passed 129 checks. MCP Jest passed 167 checks and 18 snapshot scenarios before the final gap test addition. Embedded database/compatibility tests passed 17 checks with one optional real-loopback test skipped. Export file magic and GLB parse-back tests passed for all five formats. Fresh final verification logs are in `artifacts/implementation-tests.log`, `implementation-build.log` and `implementation-lint.log`.

Gaming acceptance at the captured room size resolves RGB lighting, gaming system, leather rug and white textured tiles with four placed requirements, zero bare surfaces and zero severe layout errors. Both schematic and actual editor before/after PNGs are in `artifacts/gaming-room-acceptance`. The test fixture route was removed after capture.

The initial build encountered filesystem permission errors in .next and was retried with authorized local build access. The initial lint command lacked configuration. A Next.js flat ESLint config is now included, and the final lint output records any existing and new issues to resolve.

Git index writes were denied by the workspace sandbox. The starting tree contained 72 modified files and many untracked files, so a broad commit would include earlier work. The implementation remains reviewable in the working tree pending isolated staging and final checks. Do not claim a clean checkpoint or all acceptance complete until those checks and the remaining items above are addressed.

Final source typechecking passed after removing the generated dev validator referring to the deleted QA fixture. The final MCP run passed 168 Jest tests, 18 snapshots and 17 database/compatibility tests. One optional loopback test was skipped in that run. Lint reports 109 errors and 68 warnings across the checkout with the newly installed default Next.js rules. Lint acceptance and separate workstream commits remain incomplete. The implementation deliberately records unsupported portions above as skipped rather than claiming they shipped.

The tool names, principal schema inputs and outputs are indexed in TOOLS.md. Inspect the six migrations and enable production flags in staging first. Verify hosted OAuth consent, editor draft recovery and concurrent saves, download expiry, and visual quality before rollout.

Visual review of after-editor-cutaway.png confirms the gaming desk, screens, chair, textured rug and tile floor. The cutaway image has muted RGB visibility and a large exposed stage. Visual polish acceptance remains incomplete despite the deterministic requirement coverage checks.

The final production build completed successfully after stale QA dev types were removed. Source TypeScript and production compilation are green. Lint remains failing as recorded above. Changes are uncommitted.

## Commit preparation — 27 November 2026

The current source passes 129 workspace tests, 189 MCP Jest tests, 18 snapshots and 17 database/compatibility checks. One optional loopback test is skipped. TypeScript passes. These results supersede the earlier test counts and carry_contents type failure.

Work is grouped into local commits for editor features, OAuth connections, MCP design/reliability tools, and setup documentation. Unrelated community/share changes, local logs, artifacts and Supabase CLI cache files stay outside these commits. Deployment and production migrations remain manual.

To test Codex OAuth, first deploy the commits, apply the OAuth prerequisites described in CONNECTING.md, and enable MCP_ENABLED and MCP_CONNECTOR_OAUTH. Add the server with codex mcp add roomsketch --url followed by your deployed /api/mcp URL, then run codex mcp login roomsketch. Complete RoomSketch approval in the browser.

The downloadable Claude Code plugin currently uses ROOMSKETCH_MCP_TOKEN. Create a token in Connections, set it in the terminal that launches Claude Code, extract the plugin download and launch with claude --plugin-dir ./roomsketch-plugin. The plugin archive and OAuth paths pass their automated tests. A successful hosted sign-in still requires deployment verification.
