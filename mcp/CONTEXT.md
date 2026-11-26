# Context for future changes

Read README.md before modifying this integration.

The MCP server is a stateless adapter in the existing Next.js application. MCP requests use account-owned opaque tokens issued through browser OAuth or manual token creation. The existing browser session is used for OAuth approval and connection management. Store only token and authorization-code digests. Do not add shared global state containing users, projects, or SDK sessions.

The canonical design is the existing multi-floor ProjectFloorPlan plus SceneConfig and its opaque revision. Never save an independent agent-generated scene_json without updating the canonical document. Reuse the existing scene converter. Keep browser/client imports out of the server path: lib/helpers.ts is client-only, which is why the converter now imports its small ID helper from lib/workspace/entity-id.ts.

New commands belong in schemas.ts and document.ts, not inside individual tool callbacks. Preserve unsupported editor data. Validate inputs at runtime, respect dimension locks/dependent entities, and commit all derived state plus idempotency receipt together. Persisted furniture rotation is radians; public MCP rotation is degrees. The renderer multiplies horizontal target dimensions by 1.3; the adapter compensates at its boundary.

Every read must check both token project restrictions and database ownership. The elevated database client makes these checks mandatory. The write RPC repeats authorization at commit. Keep the RPC executable only by service_role. Avoid adding direct client policies for token hashes or operation receipts.

Editor revision polling, visual draft comparison, polygon/shared-wall authoring, bounded route analysis, design comparison, and durable bounded exports are implemented. External model upload, heavy rendering, and community assets remain future scope. Custom model assemblies live in canonical furniture state and use the same parts for editor rendering and standalone GLB output. Capability responses describe actual behavior. Never claim a server save updates an unsaved browser document automatically.

Run npm run test:mcp, npm test, and TypeScript checks after changes. Use the read-only smoke script for a configured real deployment. SQL tests use embedded Postgres and never connect to live Supabase.
