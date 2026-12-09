# Missing Architect activity investigation

Checked 3 December 2026 for The Aurelia Estate (`5392e913-4ba8-4f81-afb1-533d8f2b9a63`). No deployment, project write, layout change, or migration was performed.

## Deployment and visibility

The production alias resolved to deployment `dpl_UPG1XZ1EtNyrb3TtwTffmseqXMSo`, created at 21:52 IST, with source commit `982edd7123044f1479af9a42615869b9b6aea579`. That commit's editor does not import or render `ArchitectAgentMenu`. The checkout's launcher was added later in `c09e584` and floated over the workspace in `df075ad`. Restarting the existing deployment with server logging flags did not publish those UI changes.

Vercel's production environment list contains `LIVE_AGENT_SYNC` and `LIVE_AGENT_CONTINUITY`, but no `NEXT_PUBLIC_LIVE_AGENT_SYNC`. The public activity endpoint returns 401 (authentication required), rather than the disabled endpoint's 404. The server activity route is therefore enabled. The browser transport requires the public flag to be `true` at build time; setting the server flags alone cannot start browser subscriptions.

The local launcher is always rendered outside walk mode. It opens on click; incoming events do not automatically open it. Its editor feed only includes runs matching the current project. These visibility rules cannot explain an absent launcher in the older deployed editor.

## Event emission and project binding

Read-only queries against the configured Supabase database found the target project, but no runs for that project or its owner; the activity tables were empty. Table and summary-column reads succeeded. There is no persisted feed for polling or realtime to recover for those actions.

Both the deployed source commit and current source instrument preview/save with `beginBuildRun`, using the supplied project ID and base revision. Existing-project runs are bound before the first event; successful saves bind their committed project and revision. Project filtering is correct and has regression coverage.

The exact reason those hosted calls did not create runs remains unconfirmed. The existing optional instrumentation silently ignored database result errors and exceptions, including ownership lookup, insert, event RPC and timeout failures. A runtime-log query could not cover the incident because of the hosting plan's retention limit. Do not infer a database migration failure or timeout from the absence of records alone.

## Local fixes and validation

Server activity failures now emit a bounded diagnostic containing only `live_agent_delivery_failed`, a fixed stage and an allowlisted database error code. No database messages, credentials, arguments, project contents, IDs or hashes are logged. Activity remains optional and failures do not fail project builds/saves.

The browser store now reconnects after signing in when it has no session owner, including sign-out/sign-in without a page reload. Previously the `sessionOwner` truthiness guard prevented that reconnect. Regression tests cover reconnect, project binding and returned storage-error diagnostics, alongside existing scope isolation, incremental replay and polling tests.

All 18 tests in the five targeted root activity suites passed. Targeted ESLint, root-only TypeScript (zero diagnostics), and `git diff --check` passed. The initial broad test selection also discovered nested worktree copies; the successful rerun used exact root test paths. The default TypeScript project similarly includes nested worktrees, so it was stopped in favor of the root-only check.

## Remaining hosted work

Publish a reviewed release containing the Architect editor integration and these fixes, with `NEXT_PUBLIC_LIVE_AGENT_SYNC=true` present during the build, and both server flags enabled. Coordinate that release with the concurrent MCP furniture work; this investigation intentionally did not deploy.

After release, open the signed-in target editor and invoke a real preview/save through the connected MCP account. Confirm a project-bound run appears and the launcher opens its persisted events. If run creation still fails, use the new stage/code diagnostics to identify the cause. Existing absent activity is not backfilled. Hosted authenticated realtime delivery and visual interaction were not validated in this investigation.

## Post-release read-only verification

The originating chat subsequently reported publishing `dpl_AuE5N2otSWePwtcAGmnbos5qkXQC` with the Architect UI, these fixes, the public build flag and both server runtime flags. It requested read-only verification after real connected MCP preview/save calls.

The final request `93b3df69-f06d-4494-82a3-1f16f602a50f` has a durable operation receipt for saved revision `4b3c272d-1bf2-449e-9c06-4206d3f54741`. However, another read of the target project's activity runs returned no rows. There are therefore no persisted events for the menu to retrieve for these calls.

The new production diagnostics now identify the failure before run insertion: four `/api/mcp` warnings at 17:06:28, 17:06:46, 17:07:08 and 17:07:26 UTC report `live_agent_delivery_failed`, stage `project_lookup`, code `unavailable`. These belong to the new deployment. The saved request's MCP token owner matches the project's owner, ruling out an actual account ownership mismatch for that request.

Three read-only ownership lookups using the same predicate and 600 ms timeout succeeded from the local environment in 254–281 ms. This confirms the row and credentials used locally can satisfy the predicate, but does not establish latency or credentials inside the hosted function. A hosted 600 ms lookup timeout is a plausible cause; `unavailable` does not distinguish an abort from other transport failures or a missing row. Establish the failure category before claiming a timeout as proven.

The next server fix should classify timeout/network failures separately and give activity storage calls a realistic bounded timeout for the hosted region. No further deployment or project mutation was performed during this verification. The browser launcher, authenticated feed response, and realtime delivery remain visually/unverified because the main chat reported native CUA initialization failure; no database rows were fabricated to simulate success.

## Production fix — 4 December 2026

The user authorized investigating, fixing and publishing the failure. Current production had advanced to `5a8ffae`, so the hotfix was built in an isolated worktree based on that revision. Unrelated working edits and the deployed landing/MCP changes were preserved.

A fresh preview-only call reproduced `project_lookup` failure on the old production build, while staging the project succeeded. The hotfix increases the five optional activity storage calls' individual timeout from 600 ms to 5000 ms, retains the owner predicate and all scope checks, and distinguishes timeout/abort errors from missing rows in sanitized diagnostics. No database messages or project contents are logged.

Twenty targeted tests passed, including a healthy 900 ms ownership lookup and a stalled lookup that terminates at five seconds. TypeScript, targeted ESLint and whitespace checks passed. Commit `0cc4a5c6525aa2748e96c931830fa7069fd03db0` was pushed to `master`.

Production deployment `dpl_84B1a6NzCtuFSKdeDwzxMbjCHqFW` is READY and assigned to `https://roomsketch.vercel.app`; the connected MCP capabilities response confirms the same commit SHA. The earlier direct deployment of the same fix, `dpl_H7x9SMHJom6KKFPRUPQ5f63cLU8e`, also passed hosted verification before the Git deployment completed.

The same preview-only operation on the final Git deployment now persists project-bound run `8be6f49a-ec21-4613-8274-cbc5bd1a7433` for request `ffedbf5b-57af-46e1-bad0-99e847c37c90`, at sequence 4 and phase `preview_ready`. Its persisted events are Preparing, Building, Validating and Preview ready, including the passed workspace-readiness check. The first hotfix deployment independently persisted run `b4371e1a-1cd0-48cd-a1a5-8f0c45c0e54d` with the same four phases and no activity-delivery warnings.

The check staged the existing roof configuration without saving. The mansion's saved revision remains `4b3c272d-1bf2-449e-9c06-4206d3f54741`. No furnishings, layout or authoritative project contents were changed. Hosted persistence is now verified; visual browser interaction and authenticated Broadcast latency were not measured in this follow-up.
