# RoomSketch MCP

RoomSketch's hosted MCP server lives here. The Next.js adapters are intentionally small; this directory owns authentication, schemas, tools, editing logic, previews, documentation, and MCP-specific tests.

Codex and Claude Code connect through RoomSketch browser sign-in. Enable connector OAuth for Claude.ai and ChatGPT following the [connection guide](../docs/CONNECTING.md). Manual access tokens are available for scoped and automated workflows.

## What works

- Roofs through `set_roof`: flat, gable, hip and shed, including pitch (5–65 degrees), ridge direction (`x`/`z`), overhang, thickness, color, finish and flat parapets. Optional sections define compound roofs on different floors. Schema discovery, editor controls, requirement verification, schematic exterior previews and GLB exports use the same geometry. Roofs are hidden in cutaway and x-ray inspection.

- Stateless Streamable HTTP at `/api/mcp`, using the official MCP TypeScript SDK.
- Account-owned, expiring, hashed, revocable access tokens; read/write scopes and optional project restrictions.
- OAuth discovery, client registration, and browser approval tied to the user’s RoomSketch account. Connector OAuth adds client metadata documents, hosted callbacks, and refresh tokens.
- Connection management and manual token creation at `/mcp`, with client setup at `/docs/mcp`.
- Project listing, inspection, and idempotent creation subject to plan project limits.
- Catalog search for furniture, materials, opening variants, lighting fixtures, and outdoor objects.
- Previewing and atomically applying batches for layout, glazed storefronts, furniture, lighting, signage, room themes, and outdoor objects.
- Standalone GLB generation for configurable presets and custom assemblies.
- Runtime argument validation; dimension locks, opening bounds, dependent-opening checks, and placement warnings.
- Canonical document persistence plus existing derived 3D scene/workspace conversion.
- Revision conflict detection, retry receipts, per-token request limits, and a bounded request body.
- Revision-bound schematic SVG floor previews, an MCP guide resource, and a design brief prompt.

MCP edits work without an editor tab being open. Open tabs currently require reload to see remote changes. An unsaved tab is not live-synchronized with MCP: save it before starting an agent session. A stale canonical save is rejected by the existing revision check.

## Setup

`NEXT_PUBLIC_PAYMENT_GATE_ENABLED=false` (the default when unset) enables free access, the full feature library and unlimited projects in both the app and MCP. Production must be rebuilt after changing this public flag. MCP capabilities expose the effective access mode and a `null` project limit for unlimited access. Authentication, ownership, revision checks and operational safety limits still apply.

Generated CLI configuration, documentation, and plugin downloads use `NEXT_PUBLIC_MCP_URL`, defaulting to `https://roomsketch.vercel.app/api/mcp`. This stays public even when the page is viewed on localhost. For local-server testing, explicitly set `NEXT_PUBLIC_MCP_URL=http://localhost:3000/api/mcp` before building. This public setting is embedded at build time; rebuild after changing it. Create tokens on the same account/database as the server you connect to.

1. Install dependencies with `npm ci`. The payment adapter is pinned to a compatible version; keep the committed lockfile so production uses the same dependency graph.
2. Apply all MCP and project-revision migrations in chronological order, including the connector OAuth, custom objects, export jobs, mutation audit, catalog gaps, and 202611270001 export reliability migrations, before enabling their feature flags. These migrations assume the existing projects table has the workspace columns.
3. Configure these server environment variables:

   ```dotenv
   MCP_ENABLED=true
   MCP_CONNECTOR_OAUTH=true
   NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-public-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-server-only-service-role-key
   ```

   Set `MCP_OAUTH_SIGNING_KEY` to a stable random secret across instances to sign OAuth client registrations independently of the service role key. It defaults to the existing server-only service role key. Changing the signing key requires clients to register again. The service key is used only inside server modules and must never be supplied to an MCP client. Existing browser login uses the public anon key. `MCP_ALLOWED_ORIGINS` optionally accepts a comma-separated list of additional browser origins for `/api/mcp`; native clients normally omit Origin. Token-management writes always require the deployment's own Origin.
   Refreshable OAuth defaults on in every environment. Apply `202611290001_mcp_refresh_retry.sql` before deploying this version. It accepts identical refresh retries for 30 seconds to avoid revoking a connection when multiple chats refresh together. Set `MCP_CONNECTOR_OAUTH=false` only for a legacy deployment without connector migrations.
4. Start RoomSketch with `npm run dev`.
5. Open `/docs/mcp` and connect using your client. The configured MCP endpoint and the RoomSketch OAuth pages must be served from the same origin. In Supabase Auth, ensure the app’s existing `/auth/callback` URL is allowed for that deployment.

## Connect Codex

```sh
codex mcp add roomsketch --url https://roomsketch.vercel.app/api/mcp
```

Codex can start browser sign-in when it discovers OAuth. Run `codex mcp login roomsketch` if prompted to sign in separately. In the desktop app, open **Settings → MCP servers**, add the URL using Streamable HTTP, restart, and select **Authenticate**.

## Connect Claude Code

```sh
claude mcp add --transport http --scope user roomsketch https://roomsketch.vercel.app/api/mcp && claude mcp login roomsketch
```

Run the line above in PowerShell 7+, Command Prompt, Bash, or Zsh. If RoomSketch is already registered, run only `claude mcp login roomsketch`. Approve access in your browser, then start a fresh Claude Code session and run `/mcp` to verify the connection. You can also select **Authenticate** from Claude Code’s `/mcp` menu. To add RoomSketch to your Claude account, use [Claude Connectors](https://claude.ai/customize/connectors) and the [custom connector instructions](../docs/CONNECTING.md#claudeai).

Sign in to RoomSketch if prompted, approve access, and return to the assistant. Browser connections last 30 days. Use the client’s login command to renew access. Review or revoke connections from `/mcp`.

## Connect with a manual token

Open `/mcp#create-token` to create a revocable token. For project-level restrictions or token-authenticated setup, follow `/docs/mcp#tokens`. Save the token when it is shown and keep it out of chat and source control. The optional Claude Code plugin template at `/docs/mcp#plugins` uses this authentication method.

## Verify the connection

```powershell
$env:ROOMSKETCH_MCP_URL = 'http://localhost:3000/api/mcp'
$env:ROOMSKETCH_MCP_TOKEN = 'your-token-from-roomsketch'
npm run mcp:smoke
```

This uses the official SDK client to initialize the connection, discover tools, read capabilities, and list projects. It does not create or change projects.

For a first editing test, ask the connected assistant:

> Read RoomSketch's capabilities. Create a project named MCP Test, then add a 4 m by 3 m bedroom, a door that fits on its north wall, and a chair from the catalog. Preview the batch, apply it, return the SVG preview and private editor link. Ask before reusing an existing project if my account has reached its project limit.

Then open the link and confirm that the 2D and 3D design is editable. Follow with a resize request and confirm that stale revisions and invalid opening placements are handled rather than overwritten.

## Tools

| Tool | Behavior |
| --- | --- |
| `get_capabilities` | Supported operations, coordinates, scopes, entitlements, limits |
| `list_projects` | Paginated owned projects, additionally filtered by grant |
| `get_project` | Latest revision and entity IDs; optional floor filter |
| `create_project` | Blank canonical project, initial floor, private editor URL |
| `get_design_guidance` | Activity-based guidance on workflow, objects, surfaces, textures and lighting |
| `search_catalog` | Supported IDs, dimensions, material domains, fixture anchors, and suitability hints |
| `generate_furniture_glb` | Standalone GLB from a configurable preset or shape assembly |
| `preview_changes` | Validate proposed edits without saving; IDs are provisional |
| `preview_workspace_build` | Validate a whole workspace across up to five batches without creating a project |
| `save_workspace_build` | Commit the previewed build in one private revision and return the saved editor link |
| `review_workspace` | Review saved scene data for blocking geometry issues and get suggested repairs |
| `preview_workspace_repairs` | Stage safe outdoor surface trims and get operations and a receipt for apply |
| `render_editor_review` | Capture cutaway, exterior, and eye-level views using the editor when a private Chromium worker is configured |
| `apply_changes` | Atomic commit with `base_revision` and retry-safe `request_id` |
| `validate_project` | Geometry errors and placement/layout warnings |
| `get_preview` | Schematic SVG text bound to the saved revision and requested floor |

The `roomsketch://guide` resource includes the design guidance and edit workflow. Start any brief with `design_workspace`. Existing clients can continue to use `design_house`.

### Furniture textures and colors

For directional catalog seating, pass `face_toward: { "x": 4.2, "z": 3.5 }` to `place_furniture` or `move_furniture` to aim the seat at a same-floor point. Do not pass `rotation` with it. An explicit rotation remains clockwise plan degrees and is applied unchanged; an edit with neither field preserves the existing angle. Check `facing_at_zero` in the catalog and `facing_direction` in `get_scene`. The north-facing sofas turn east at +90 degrees, but the upholstered cafe banquette starts facing south.

Use the `restyle_furniture` prompt or `get_design_guidance` with topic `furniture_finishes` for the furnishing workflow. Search materials with `domain: "furniture"`, then set `material_id` on `place_furniture` or `move_furniture`. For example, `material_id: "leather-012", material_tint: "#8C8F93"` gives supported sofa upholstery a grey base color while retaining its leather normal and roughness maps. The tint replaces the color map rather than multiplying grey by the original brown leather image. Identified metal, wood, glass and light-emitting slots stay distinct.

Both fields persist through revisions and scene exports. Set `material_id: null` to restore the model's authored material, or `material_tint: null` to restore the selected finish's original color. Use `finish_palette` for custom presets and `rug_finish` for rugs; those objects do not support this model-material override. Resize in metres, check the whole seating group and routes, preview, save using the returned token, then verify the saved revision. Schematic previews cannot verify leather grain or sheen.

### Batch example

Use actual project/floor IDs from the tools. `ref` is a batch-local alias for a newly created entity. Later operations can refer to it. Preview-generated IDs are not durable; use the IDs returned by the successful apply call.

```json
{
  "project_id": "uuid-from-create-project",
  "base_revision": "revision-from-get-project",
  "request_id": "a-new-uuid-for-this-write",
  "operations": [
    {
      "op": "add_room", "floor_id": "floor-id-from-project", "ref": "bedroom",
      "label": "Bedroom", "x": 0, "z": 0, "width": 4, "depth": 3
    },
    {
      "op": "add_opening", "floor_id": "floor-id-from-project", "ref": "door",
      "room_id": "bedroom", "type": "door", "wall": "north",
      "position": 1, "width": 0.9, "height": 2.1, "sill_height": 0
    }
  ]
}
```

Use `get_capabilities` for the current operation list and `schemas.ts` for the runtime contracts. A room with openings, wall lights, or decor requires explicit removal of those entities before deleting the room. Moving a furnished room requires moving its furniture separately. Resizing respects dimension locks and revalidates attached openings.

### Design any workspace

- Use `get_design_guidance` before choosing assets. Search the catalog with activity terms such as `focused work`, `reception`, or `ambient`. To check finish choices, filter `materials` by `domain` and review `textured`, `roughness`, and `suitable_for`.
- The catalog includes work surfaces, shelving and dividers alongside the original café pieces. Glazing and outer areas use the same tools in retail, offices, homes, and other spaces.
- `set_brand_theme` sets a room's palette. `add_brand_sign` places an editable wall sign with optional local color overrides. Use `set_room_material` with `domain: "wall"` and a wall name for an accent wall.
- `add_light` accepts the anchor reported by the catalog. Use `set_scene_lighting` to set project-wide ambient intensity and daylight.
- `place_outdoor` can position sidewalks and patio umbrellas with custom width, depth, and color. The preview includes their footprints.
- `generate_furniture_glb` returns a standalone base64-encoded GLB. Use the same asset, dimensions, finishes, and parts with `place_furniture` for an editable object. Use `height_offset` for equipment placed on a support surface.
- For bespoke pieces, use `asset_id: "custom_model"` and provide up to 32 `model_parts`. Each box or cylinder has a center `position: [x, y, z]` and `size: [width, height, depth]` in metres. Optional `finish`, `color`, and `opacity` customize the parts. RoomSketch centers the horizontal bounds and grounds the assembly at its lowest point. Overall dimensions default to the assembly bounds. The Custom Models category in the editor exposes the same model controls.

### Coordinates and dimensions

- Metres throughout the public tool API; convert feet before calling.
- A rectangular room's X/Z position is its minimum corner. Width runs along X and depth along Z.
- Tool `north` is the room's minimum-Z wall, `south` maximum Z, `west` minimum X, and `east` maximum X. This is a plan convention, not a surveyed geographical heading.
- An opening's position is its centre offset along the wall, measured from the room's minimum X or Z corner.
- Furniture position is its centre. Tool rotations use degrees, converted to the editor's stored radians. `get_project` converts them back to degrees.
- Furniture width/depth arguments describe target physical dimensions; the adapter compensates for the current renderer's 1.3 target multiplier. Returned inspection targets use physical dimensions. Model-specific orientation offsets remain the editor's responsibility.
- Existing polygon rooms, stairs, and string-light paths are preserved. These entities can be authored in the editor.

## Request lifecycle

```text
POST /api/mcp
  -> enabled/origin/body checks
  -> hash bearer token, verify grant/expiry/revocation, consume rate allowance
  -> fresh SDK server and stateless HTTP transport for this request
  -> validate tool arguments
  -> verify scope and project ownership
  -> load canonical document
  -> apply operations on a clone and validate
  -> regenerate existing scene_json and workspace_config
  -> database transaction checks revision and saves document + retry receipt
  -> return IDs, revision, diagnostics, and private editor link
```

The assistant plans the layout on its side. The server performs application operations, not an additional model inference loop. The renderer stays in the user's browser. There is no VM, resident process, Redis session store, or background render worker required for these tools. The Next.js adapter uses the Node runtime and a 30-second request maximum; actual hosting limits must support that configuration.

The SDK implementation currently installed is 1.32.x. The automated handshake test exercises protocol `2025-11-25`; verify actual Codex/Claude Code versions during connected-client testing. Do not claim support for a newer protocol solely because newer specification pages exist.

## Security and persistence

- Tokens carry `projects:read` and optionally `projects:write`. All credential records belong to the signed-in account. Tokens have no implicit share/publication permissions.
- Elevated Supabase access is restricted to server code. Every project read explicitly filters `user_id`; grant restrictions are also checked. The write RPC repeats ownership, scope, expiry, and revocation checks at commit.
- Only `service_role` can execute MCP RPCs or access token hashes and operation receipts. Browser roles have no direct access to those tables/functions.
- A new SDK server and transport are created for each request, preventing cross-user mutable server/session state.
- MCP defaults off until explicitly enabled. Native MCP transport and OAuth protocol endpoints bypass browser cookie refresh. Browser approval and connection management use the RoomSketch session and same-origin checks.
- OAuth requires S256 PKCE and a registered callback. Codes expire after two minutes and are atomically consumed at exchange. OAuth tokens are bound to the configured endpoint and revocable from Connections. Connector OAuth adds one-hour access tokens and rotates refresh tokens for up to 30 days.
- Maximum 120 authenticated requests per minute per token, 100 operations per batch, 256 KiB request body, 20 floors, and 2 MiB saved documents for MCP inspection. These are initial bounds to tune after measurement.
- `request_id` is scoped to a token. Reusing it with the same arguments returns the original result; changing the payload is rejected. The receipt and document update share a database transaction.
- The canonical revision remains compatible with the editor save endpoint. On conflict, read again and replan. Do not automatically overwrite with a fresh revision.
- MCP creates serialize per account and enforce current plan limits. The existing browser create route uses a separate count/insert path; unifying account-wide creation locking across both surfaces remains a follow-up.
- Successful retry receipts remain valid for 24 hours. The revision cleanup function removes expired receipts.
- Unexpected tool errors return a generic message; credentials are never logged. Known errors return codes such as `revision_conflict`, `invalid_geometry`, `insufficient_scope`, `unsupported_asset`, and `project_limit`.

The SVG is a schematic, not a photorealistic render. Room overlap and furniture-centre warnings are not full collision detection. Shared-wall topology repair, regulation checks, and design optimization are not implied by validation success.

## File map

| File | Responsibility |
| --- | --- |
| `handler.ts` | HTTP boundary, origin/body bounds, transport lifetime |
| `server.ts` | Tool, resource, prompt registration and structured results |
| `auth.ts` | Token hashing/authentication, scope/grant checks |
| `schemas.ts` | Public operation and token runtime schemas |
| `document-schema.ts` | Safe inspection of existing saved documents |
| `document.ts` | Pure editing, geometry diagnostics, document summaries |
| `catalog.ts` | Server-readable built-in catalog and material filtering |
| `service.ts` | Authorized project queries and transactional persistence |
| `preview.ts` | Safe, revision-associated SVG serialization |
| `scripts/smoke.mjs` | Real deployed/local read-only SDK connection check |
| `tests/` | Domain, HTTP protocol, auth, and embedded Postgres tests |
| `../app/api/mcp/route.ts` | Next.js MCP adapter |
| `../app/api/mcp/tokens/route.ts` | Cookie-authenticated credential management |
| `../app/mcp/` | Connection/token UI |
| `../supabase/migrations/202611190002_mcp.sql` | Database changes |

## Complete a new design

For a new build, send the same `design_brief` to `preview_changes` and `apply_changes`. For example, use `{ "brief": "Warm neighborhood coffee shop with timber counters, dark metal window frames, shaded seating, and warm task lighting", "building_type": "cafe", "outdoor": true }`. Use operations for specific catalog materials and lights.

Completion still runs on new builds when the brief is omitted. Optional `request_text` gives it context. Otherwise it uses the project and room names. Existing projects with unfinished entities receive missing finishes on ordinary edits. An ordinary edit leaves the roof, ground, seating and fixtures in place. Both tools return `completion_skipped` entries with an item and reason. See [the editor audit and catalog notes](../INTERIOR_ENHANCEMENTS.md).

## Automated checks

```powershell
npm run test:mcp
npm test
npx tsc --noEmit
npm run build
npm run mcp:check-build
```

The MCP suite runs Jest tests plus real SQL against a disposable in-memory PGlite database. HTTP tests use the real SDK and transport with mocked persistence/token lookup; SQL tests independently execute the actual migration and RPC functions. They do not replace connected staging tests, managed Supabase RLS/infrastructure verification, or multi-connection concurrency/load tests. PGlite's minimal fixture does not recreate your entire production schema.

## Future scope

1. Architectural optimization and automatic splitting of partially overlapping wall spans.
2. Hardware-rendered remote 3D previews and complete scene GLB fidelity.
3. Broader custom-object primitives and a dedicated custom-asset library browser.
4. Fine-grained mcp:* scope migration and plan-specific request quotas.

The current implementation, flags, migrations, activation steps, and remaining acceptance checks are recorded in [the progress report](../docs/PROGRESS.md). OAuth connector setup is described in [Connecting](../docs/CONNECTING.md).

Official references: [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Codex MCP](https://developers.openai.com/codex/mcp), [Claude Code MCP](https://code.claude.com/docs/en/mcp).

## Reliability contract 0.3.0

Preview responses include an expiring preview_token bound to the account, saved document, name, material entitlement, operations, and brief. Pass it unchanged to apply_changes. Preview receipts are required by default. MCP_REQUIRE_PREVIEW=false is the explicit legacy-client compatibility setting. MCP_PREVIEW_SIGNING_KEY must be stable across server instances. It falls back to the OAuth signing key or service-role key.

Set `auto_repair: true` on both preview and apply to trim supported site surfaces as part of the staged draft. At final handoff, `require_ready: true` on apply blocks saved revisions with unresolved geometry or unverified explicit requirements.

For a complete new design, call `plan_workspace_design` first. It returns multiple-choice questions for the assistant to present when preferences are missing. From an exterior photo, document visible features in `design_plan.observations` and record the inferred interior separately in `design_plan.assumptions`. Assign distinct room refs, specify direct door or passage links, and name the rooms serving each stair landing. Use room-scoped `requested_requirements` for furniture. The preview reports mismatches against the plan, circulation problems, and dining chair alignment findings. Planned draft builds can save after geometry, circulation, planned rooms and explicit requirements pass, even when the native review worker is unavailable. Native visual review remains required for reference_verified handoffs; unavailable evidence is reported explicitly. Inspect the preview and repair issues before saving automatically when the user requested creation or edits. Explicit preview-only requests stay unsaved.

Use `get_build_schema` to look up the required and optional fields of up to eight operations. The default response contains build metadata and selected operation fields; set `full: true` for the complete nested schema. Use `get_design_guidance` with selected topics or `full: true` for all guidance. When catalog search is enabled, `search_catalog_batch` retrieves up to eight asset needs in one call. For a full workspace build, send `build_json` as a JSON string containing `batches` and optional `design_brief`, `requested_requirements` and `auto_repair`. Each batch supports up to 100 operations. Use `ground` for the first floor and use unique references throughout the build. Supply a name for a new workspace, or the project ID and current base revision for an existing one. The preview includes a native image when rendering is available. Use `preview_floor` to select a floor and `preview_view` to request a plan, cutaway, exterior, or eye-level view. The result identifies schematic and editor renders explicitly. Pass the same build arguments and the returned `preview_token` to `save_workspace_build` without the preview controls. Verify the saved revision with `get_project` before handing off the editor link.

For historic masonry projects, use `add_wall` or `update_wall` for tall standalone or polygon-hosted walls. Set `wall_thickness` on rectangular rooms to model the usable interior. In `add_wall_opening`, choose `type: "opening"` and `variant: "opening-archway"` for an open arch. Height is measured to the crown. Use `arch_rise` to set the curve above the springline. Search `list_materials` with `query: "stone"` or `query: "marble"` and the target surface domain. Use `update_stair` with a compatible stairs finish and verify it in the saved stair record. Existing stair types retain their geometry.

Use `requested_routes` to verify up to six clear paths on the draft before saving. Supply the floor reference, two X/Z points on room slabs, and the clearance in metres. An obstructed or unverified requested route blocks the atomic save.

The WebGL review tool is opt-in. Set `MCP_WEBGL_REVIEW=true`, `MCP_WEBGL_APP_ORIGIN` to this deployment's origin, and `MCP_WEBGL_BROWSER_WS` to the browser-level DevTools endpoint of a dedicated private Chromium worker. The worker must reach the app origin and support WebGL. The app accepts secure connections and loopback HTTP or WebSocket for local tests. A review starts an isolated browser context and injects the staged document there. Keep the browser worker inside the project's trusted infrastructure. The schematic preview stays available without the worker.

An atomic build preview can return an image and `ready: false` for a draft with blocking layout issues. Saving that draft is blocked. The incremental preview flow still rejects newly introduced blocking layout issues. Use `check_layout` for the full heuristic report.

requested_requirements supports room_id, floor_id, quantity, and excluded. Use explicit structured requirements for constraints involving placement, counts, or exclusions. Room evidence supports rectangular and polygon rooms using positioned furniture centers. Quantities count primary gaming devices independently of their monitors.

get_scene returns opaque continuation strings bound to the document and selected filters. Restart pagination after revision_conflict. Oversized tool responses return response_limit with recovery guidance.

Export enqueue calls accept a required request_id for retry safety. The export snapshot and revision are captured in one transaction. Next.js after starts processing after the enqueue response. get_job recovers queued or interrupted work. This is bounded background processing within the hosting request lifetime. Schedule GET /api/internal/mcp-export-worker every few minutes with Authorization Bearer CRON_SECRET for recovery after process termination. Configure CRON_SECRET on the server and scheduler. The worker processes up to three eligible jobs per call using the existing leases.

The capability response advertises active feature groups and strict preview mode. Use tools/list for exact tool contracts. CI includes loopback compatibility checks and TypeScript validation.

### Geometry and design review

add_polygon_room creates editable closed shapes and reuses exactly matching existing vertices and wall edges. move_wall_node edits shared vertices and requires the IDs of all affected polygon rooms. add_wall_opening places a hosted opening on a wall segment edge. remove_polygon_room preserves shared walls and requires removal of fixtures on unshared walls first. Polygon floor and whole-perimeter wall finishes use set_room_material. get_scene returns vertex coordinates, node IDs and shape hashes for subsequent edits.

update_room accepts carry_contents to move the room's furniture and point lights with its origin. Mounted openings and room-relative fixtures follow their hosts.

check_routes analyzes a saved floor or draft for a route between two X/Z points with a requested clearance. It uses a bounded sampled grid, rotated furniture footprints, walls, and door openings. Its response includes grid resolution and a bounded path. This geometric heuristic has a 100,000-cell budget and does not assess statutory access requirements.

compare_designs evaluates two or three alternatives using the same structured brief and saved revision. Each valid alternative includes a schematic preview, requirement coverage, layout metrics, a proposal hash and its own preview_token. Apply the chosen operations with the identical brief and that token. Completed draft generation uses deterministic IDs, so the saved proposal hash matches the reviewed proposal.

Editor tabs detect remote revisions by polling. Review changes shows the current active-floor design beside the saved design and lists entity differences across floors. Loading the saved state first stores dirty edits as a recoverable local draft. Draft storage upgrades older records and isolates simultaneous tabs.

### Scheduled export recovery

The workflow .github/workflows/mcp-export-recovery.yml runs every five minutes when the repository variable MCP_EXPORT_RECOVERY_ENABLED is true. Configure ROOMSKETCH_ORIGIN as a repository variable and ROOMSKETCH_CRON_SECRET as a repository secret matching the deployment's CRON_SECRET. The workflow can also be run manually.

### Local acceptance checks

Run npm run test:mcp, npm test, npx tsc --noEmit --incremental false, and npm run build. Run node mcp/scripts/check-editor-revisions.mjs with Chrome installed for the editor browser regression. Set ROOMSKETCH_UI_ORIGIN to an existing local development server to reuse it. The browser regression checks visual comparison, draft recovery, version-one draft migration, and isolation between two tabs.
# Reference furniture and interactive light power

The `reference-modern-v1` family is shared with the editor: 20 built-in furniture types use rounded upholstery, oak joinery, sage kitchen cabinets, pale worktops, and detailed bathroom fixtures. `get_design_guidance` topic `furniture_models` describes the family; `search_catalog` returns each model's appearance and render family. Place a `kitchen_island` and separate `stool_bar` assets for a breakfast counter. Set `workstation: true` on a `desk` to include monitor, keyboard, and mouse. Existing asset IDs, dimensions, finish palettes, and catalog texture controls remain supported.

Light power is available without the RGB feature flag. Use `add_light` or `update_light` with `enabled: false/true`; power is saved separately from `intensity`. Use `set_scene_lighting` with `lights_enabled: false/true` for the fixture master switch, which preserves individual settings and sunlight. `inspect_scene` reports `enabled`, effective `is_on`, `effective_intensity`, and `entity_hash`; use that hash for stale-edit protection. A legacy light at intensity zero also needs a positive intensity to illuminate.

In 3D editing mode, bulb buttons above active-floor fixtures and the object-properties Power control toggle the same saved state. The master switch disables bulb buttons while off. Read-only shares, screenshots, and GLB exports do not expose these interactive buttons. Preview, apply with the exact revision/token, then verify saved state as for other changes. Guidance topic `lighting` explains the full behavior.

### Styling and repeatable variations

For a new home, call `plan_workspace_design` with `source` and the desired `style`. Omit `variation_seed` for a fresh concept. Pass the returned `design_options.variation_seed` and the same style into `design_brief` for the entire build. Keep the same operations for exact reproduction. A seed repeats the shortlist and default finishes only. Preserve explicit layout, exclusions and surface choices.

Use `get_design_guidance` with topic `furniture_models`. Check model dimensions and support heights before placement. Review `styling_review` from `preview_workspace_build` alongside the images. These room-specific suggestions are advisory. Skip irrelevant suggestions for sparse briefs, separate closets and equivalent custom pieces.

### Automatic AI edit requests

Apply the `202612150001_mcp_edit_subscriptions.sql` migration, then rescan the RoomSketch plugin in ChatGPT. In an eligible ChatGPT cloud conversation with access to the plugin, ask it to subscribe to `roomsketch.ai_edit_requested` for your project ID. Tell ChatGPT to retrieve each request, show a preview, and wait for explicit approval before applying.

In the editor, **Edit with AI** accepts a project-wide request or a floor pin. Set `MCP_EVENTS_ENABLED=false` to disable event delivery. In project reviews, select **Request an AI preview in ChatGPT** to send a comment. Ordinary comments do not trigger an event. The server sends only the project and comment identifiers to matching active subscriptions. The MCP tool checks project access before returning the comment.

Delivery is reported separately from saving the comment. If the conversation is unavailable, use **Copy for AI** from project reviews. Event delivery uses bounded retries during submission. No OpenAI API key is required.
