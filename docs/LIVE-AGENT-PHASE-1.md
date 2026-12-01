# Phase 1 live activity and saved updates

Implemented in `codex/live-agent-phase-1`, isolated at `.release/live-agent-phase-1`, from remote production `c247f40cdfcbac80a0a94553093aaf6519adcc11` verified by `git ls-remote origin refs/heads/master` on 2026-12-01. The older MCP checkout (`12ecf47`) is an ancestor. Main checkout and release checkout were not edited. No deployment, database migration, remote project write, or credential change was performed.

## Behavior

- Preview runs do not create project rows, revisions, quota usage, or autosave writes. Runs have ordered, deduplicated sanitized events, private owner-only Broadcast, owner-RLS reads, incremental event catch-up, and 24-hour idle expiry with seven-day cleanup.
- Workspace preview/save share a server-issued run using the existing request ID plus exact build identity, credential, and owner. Legacy preview_changes and apply_changes are instrumented separately; Phase 3 supplies explicit cross-call linking. No new required MCP argument or call. Existing signatures, receipts, readiness, entitlement, atomic writes, scope and concurrency checks stay authoritative.
- Save notifications verify an exact committed receipt (token, request, save hash, project, revision). Owner-scoped read reconciliation recovers a process crash or missed completion notification. Broadcast failure does not roll back the event or project save; subsequent reads reconcile.
- Dashboard AI Activity and project badges share one private subscription per tab. Reconnect, sequence gaps and focus fetch authoritative state. Visible tabs poll every five seconds while disconnected and every thirty seconds while connected. Notifications contain no geometry, credentials, names, decisions, or raw arguments.
- `/agent/runs/[runId]` displays an owner-only timeline before a project exists, then links to the committed project. Phase 2 replaces/composes this route with its draft viewer.
- A saved-run hint triggers the existing revision endpoint. Clean editors download and apply only the exact committed revision. The page rechecks dirty state, edit generation, in-flight saves, project identity and base revision after downloading. Dirty editors offer Review AI changes through the existing comparison/draft recovery UI. Automatic refresh does not clear draft storage.
- Optional database requests have 600 ms timeouts. Optional completed-batch writers are bounded to two seconds and isolated from build errors. The completed-batch callback receives isolated copies of fully staged batches plus a final validated document. Writers must enforce their own limits/idempotency and handle late completion.

## Changed files

- `supabase/migrations/202612010001_live_agent_runs.sql`: tables, constraints, owner policies, private Broadcast receive policy, event RPC, committed-receipt reconciliation and cleanup.
- `lib/live-agent/{types,server,client,revision-refresh}.ts`: shared contract, optional instrumentation and checkpoint hooks, shared browser transport, refresh guard.
- `app/api/live-agent/runs/route.ts`: authenticated owner feed and incremental timeline.
- `app/agent/runs/[runId]/page.tsx`, `components/agent-activity/AgentActivity.tsx`: Watch timeline, activity rail and badge.
- `components/dashboard/{DashboardClient,ProjectsGrid}.tsx`: dashboard activity/card integration.
- `components/workspace/ProjectRevisionControls.tsx`, `app/projects/[projectId]/page.tsx`: notification-driven revision checks and guarded clean-editor refresh.
- `mcp/{workspace-build,server}.ts`: preview/save milestones and completed-batch composition points.
- `mcp/jest.config.cjs`: relative test glob fixes Windows .release checkout discovery.
- `env.example`: opt-in flags.
- `mcp/tests/live-agent*.{ts,mjs}`: storage/security, transport recovery, route authentication, optional hooks, staging parity, refresh races and two-tab draft fixtures.
- `docs/LIVE-AGENT-PHASE-1-CONTRACT.md`: Phase 2/3 API and composition contract.

## Validation

- Full MCP Jest suite: 250 passed, one pre-existing skip; 18 snapshots passed. Added two-tab draft fixture separately: one passed (251 Jest tests total).
- Node MCP suites, including actual migration execution in embedded Postgres: 25 passed, one pre-existing loopback skip. New migration coverage: five tests pass, including cross-account subscription denial and receipt reconciliation.
- TypeScript `tsc --noEmit --incremental false`: passed before final documentation; production build also typechecked successfully.
- Next 16.4.6 production webpack build: passed with non-secret Supabase and payment-webhook fixture configuration and Phase 1 flags enabled. Sandbox permission was required to create generated `.well-known` output. No production credentials were used.
- Targeted ESLint for new activity code, MCP integration and tests: passed. Existing revision-controls images retain two pre-existing next/no-img-element warnings. Baseline comparison of the four modified UI files finds the same nine existing lint errors and three warnings before/after; no new lint errors remain.
- `git diff --check`: passed.

## Rollout and remaining integration

1. Apply the migration in staging after existing MCP/project migrations; review existing realtime policies for any broad pre-existing policy which could also authorize another topic. Private channels must remain enabled. The new receive policy grants only the authenticated owner topic, and grants no client send permission.
2. Schedule `public.agent_cleanup_runs()` as a trusted service/database job (for example hourly). It emits inactive events and deletes runs/events older than expiry plus seven days; Phase 2 checkpoint rows should cascade with runs or extend cleanup explicitly.
3. Enable `LIVE_AGENT_SYNC=true` and rebuild with `NEXT_PUBLIC_LIVE_AGENT_SYNC=true` only after migration. Both default off. Roll back by disabling both flags; no core build/save behavior depends on them.
4. Run hosted two-account tests and measure first visible status under two seconds, reconnect recovery and peak connections. Local fixtures verify transport behavior and database policies, but do not establish hosted Supabase Broadcast latency or perform an authenticated browser/WebGL end-to-end run.
5. Phase 2 supplies checkpoint persistence, retention/size limits and read-only viewer. Compose its writer in the MCP server process via `registerWorkspaceBuildTools(..., {completedBatch})` or `registerCompletedBatchHook`; compose viewer at the reserved Watch route. No geometry belongs in notifications or dashboard cards.
6. Phase 3 supplies atomic owner/scope/base/run admission, persisted bounded decisions/checks and the optional metadata schema. Its current fixture store is not production persistence. Preserve immutable initial target on create runs and bind the actual linked-save token/request/hash for reconciliation. Use `{beginRun}` composition for workspace tools and extend the legacy batch wrappers without changing signed preview inputs. See the contract document.

A failed optional database write can omit activity for that request. Healthy subsequent save retries/read reconciliation recover records with a persisted save binding; activity never weakens or retries an authoritative project write itself.
