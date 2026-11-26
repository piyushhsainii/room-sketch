# MCP reliability implementation plan

## Completed implementation

- [x] Bind preview receipts to the account, source document, project name, entitlement, resolved operations, brief, and completed proposal hash. Deterministic entity IDs keep previews, rendered drafts, and applied documents identical.
- [x] Require preview receipts by default. Preserve older clients through the explicit MCP_REQUIRE_PREVIEW=false compatibility setting.
- [x] Verify completed layouts before saving. Reject new blockers and permit incremental repairs that preserve existing geometry errors.
- [x] Verify structured room, floor, quantity, and exclusion requirements. Resolve batch references and support polygon room scopes. Count gaming systems independently of monitors.
- [x] Advertise contract 0.3.0 and active feature groups. Declare core response envelopes, reject oversized responses explicitly, and bind scene continuation to revision and filters.
- [x] Capture export snapshots, names, and revisions atomically. Require retry IDs, retain poll recovery, and run background rendering after enqueue.
- [x] Provide authenticated scheduled recovery and a repository workflow with configurable activation.
- [x] Use compare-and-swap checks for metadata writes.
- [x] Provide visual review of open and saved editor designs, entity differences, revision polling, and recoverable dirty drafts.
- [x] Upgrade legacy draft storage and isolate simultaneous editor tabs.
- [x] Author polygon rooms using saved nodes, shapes, and shared wall edges. Edit shared vertices with explicit affected-room IDs, add hosted wall openings, set polygon finishes, and remove polygon rooms while preserving shared walls.
- [x] Move a furnished rectangular room and its contents together with carry_contents.
- [x] Analyze connected routes using walls, doorway spans, rotated obstacles, and requested clearance.
- [x] Compare two or three alternatives against the same brief and revision, with schematic previews, requirement coverage, layout metrics, and individually applicable preview receipts.

## Acceptance checks

- MCP Jest and embedded-Postgres migration tests.
- Existing workspace regression suite and TypeScript checking.
- Production Next.js build and built HTTP/OAuth boundary smoke check.
- Real loopback HTTP compatibility test.
- Headless browser test for remote revision detection, visual comparison, draft recovery, version-one storage migration, and two-tab isolation.

Run the browser check with node mcp/scripts/check-editor-revisions.mjs. Set ROOMSKETCH_UI_ORIGIN to reuse an existing local development server.

## Deployment dependencies

- Apply supabase/migrations/202611270001_mcp_export_reliability.sql after the preceding MCP migrations.
- Keep a stable MCP_PREVIEW_SIGNING_KEY across instances, or use the existing OAuth/service-role signing-key fallback.
- Configure MCP_EXPORT_SIGNING_KEY and matching CRON_SECRET / ROOMSKETCH_CRON_SECRET deployment and repository secrets.
- Set repository variables ROOMSKETCH_ORIGIN and MCP_EXPORT_RECOVERY_ENABLED=true to activate the five-minute recovery workflow.
- Refresh connected clients' tool discovery for contract 0.3.0, then verify the hosted OAuth flow and a complete preview-to-save workflow.

Remote rollout remains unverified. The local Supabase CLI has no access token, and this workspace has no authenticated hosting deployment configuration.

## Implemented bounds

Polygon rooms reuse exactly matching shared vertices and wall edges. Automatic splitting of partially overlapping wall spans requires further geometry work. Route analysis is a sampled geometric heuristic with bounded cell and operation budgets. Visual editor comparison renders the current active floor and lists differences across the saved document. Heavy remote rendering, arbitrary external meshes, and statutory building-code assessment remain outside these tools.
