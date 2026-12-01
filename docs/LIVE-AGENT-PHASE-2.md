# Live agent Phase 2 implementation

Checkout: `K:/floorplan-gen/.release/live-agent-phase-2`, branch `codex/live-agent-phase-2`.
Baseline: `12ecf4781d3f20fbc12a384337dea18bec67ae56` from the clean `.release/mcp-production` release checkout. Main workspace and other release checkouts were left untouched. The local `origin/master` ref was older (`c247f40`); no fetch, deployment or production database mutation was performed.

## Store and authenticated reads

Apply `202612010002_live_agent_checkpoints.sql` after Phase 1's `202612010001_live_agent_runs.sql`. `LIVE_AGENT_CHECKPOINTS=true` explicitly enables checkpoint writes and the read endpoint; it defaults off in every environment. Phase 1's `LIVE_AGENT_SYNC` remains independent.

`agent_run_checkpoints` stores three private snapshots per run, each at most 4 MiB. The server validator also bounds total entities to 25,000 and floors to 20. Checkpoints are outside project rows, project quota, revision history and autosave. The server derives the run owner from the Phase 1 authenticated batch context; no browser write endpoint exists. RLS allows owner-only, unexpired reads. The authenticated endpoint additionally verifies owner and TTL and sends `private, no-store` responses for every outcome, including errors. The service-only write RPC locks the run, rejects old/replayed batch ordinals and terminal/expired runs, inserts the next version and commits the Phase 1 sanitized event atomically. Broadcast carries only the existing run metadata. The hook coalesces pending newer batches within a worker; Postgres rejects stale batches across workers.

The run's TTL bounds snapshot lifetime. Schedule `agent_cleanup_checkpoints()` with the existing trusted cleanup worker/scheduler; it removes expired snapshots immediately rather than waiting for Phase 1's seven-day run deletion. Deleting a run cascades snapshots. Snapshot limits may intentionally omit large drafts; checkpoint failures must remain isolated from build and save outcomes.

## Phase 1 integration points

Phase 1 owns `lib/live-agent/server.ts`, its completed-batch instrumentation and Watch page. No copies or edits to those entry points are included here.

Register one singleton hook in Phase 1's server module after the hook registry is defined:

```ts
import { createCheckpointBatchHook } from '@/lib/live-agent/checkpoints.server';
registerCompletedBatchHook(createCheckpointBatchHook());
```

The hook accepts the observed Phase 1 shape `{ runId, ownerId, document, batchIndex, final? }`, plus optional `affectedEntityIds`. `batchIndex` must be monotonically increasing across the run; `final` uses a separate ordinal for the same final batch. Call only after meaningful completed batches and after final validation. The document is detached at the hook boundary. Phase 1 already catches hook errors; preserve that behavior. Each database write has a 1.5-second timeout. A timed-out call can still commit: batch ordinal deduplication makes retry safe.

Compose the Watch route with:

```tsx
<LiveAgentWatchViewer
  runId={run.id}
  projectId={run.project_id}
  checkpointVersion={run.checkpoint_version}
  activityRail={<YourExistingRunActivity />}
/>
```

Export: `components/live-agent/LiveAgentWatchViewer.tsx`. Props also allow an optional initial checkpoint. The existing private owner feed supplies `checkpointVersion`; the viewer opens no second Realtime connection. A version hint, focus, online/reconnect or return from a hidden tab fetches the authenticated latest state. Five-second polling covers lost notifications. Slow reads skip superseded checkpoints, only one read is active, fetches time out after 15 seconds, and requests abort when hidden/unmounted. A run change resets the session; checkpoint versions never remount it.

Endpoint: `GET /api/live-agent/checkpoints/[runId]?after=N` -> `{ version, checkpoint: null | { runId, version, sequence, document, affectedEntityIds, createdAt } }`. Owner/account and expiry failures are indistinguishable 404s. Unauthenticated requests return 401; auth/storage outages return 503. No run/project IDs are accepted as an ownership substitute.

Phase 3's `RunTimelinePanel` can occupy `activityRail` directly. Its feed remains Phase 1's responsibility. The fallback rail displays only confirmed checkpoint state.

## Viewer and fixtures

The dedicated read-only split view reuses `EditorPreview`, `Scene3D`, existing orbit/frame controls and `PrintableFloorPlan2D`. It imports no editor draft/autosave providers and passes no object mutation callbacks. Existing project links return to `/projects/[id]`, preserving that editor's own dirty/base-revision safeguards.

Canvas and asset caches remain mounted across checkpoint, inspection and mode changes. Unchanged floors retain reference identity. New entities receive brief 2D and 3D highlights; when the hook omits IDs, the client derives a bounded entity diff. Manual camera, floor, inspection and 2D pan/zoom interactions pause following. Geometry continues updating. Resume follows the current build floor. Camera and inspection remain under the user's control; frame/reset is explicit. Both the 3D camera and the 2D viewport bounds remain stable when geometry grows. A removed selected floor falls back to the first available floor. WebGL initialization/render errors and context loss automatically switch to usable 2D. Hidden tabs and the inactive 3D mode suspend the renderer's frame loop without remounting it.

Local fixture command (no database/env credentials needed):

```powershell
$env:LIVE_AGENT_FIXTURES='true'
node K:/floorplan-gen/node_modules/next/dist/bin/next dev --webpack -p 3012
```

Open `/internal/live-agent-fixture` for a small interior or `?scene=fortress` for two floors and three incremental batches. This route is always 404 in production, even with the fixture flag enabled. Production paths never fall back to fixture geometry.

## Validation

- Fourteen focused Jest tests and sixteen renderer/document regression tests pass (30 total) for bounded downloads, hidden tabs, reconnect/errors, ordering, unchanged floor reuse, follow selection, snapshot detachment/limits, authenticated route reads and cursor downloads, stale-auth denial, derived highlights, and write coalescing/recovery.
- Four PGlite tests pass for private pre-save checkpoints, monotonic/replay/final versions, real owner RLS and denied client writes, retention, rollback on invalid/oversize input, terminal/expired rejection and cleanup. Tests use a minimal Phase 1 schema fixture; repeat against the full Phase 1 migration when phases are combined.
- TypeScript, lint on the new modules/tests, and `git diff --check` pass. The production webpack build passes with dummy webhook signing configuration and placeholder Supabase URL/key, after allowing Next to create its generated `.well-known` directory outside the restricted sandbox. No real credentials or deployment were used.
- After starting the local dev server with socket access, Chrome verified both small interior and fortress fixtures render checkpoint 3 in 3D. The fortress viewer shows two floor choices and an activity rail, pauses following after manual framing, opens the labeled 2D plan, changes 2D zoom to 120% and resumes following. Initial browser attempts had timed out under socket restrictions. Forced WebGL loss, frame-time comparison, full private-channel integration and dirty-editor multi-tab verification remain rollout gates. Do not infer those checks passed from unit/database tests. The local fixture dev server was stopped after verification.

Jest's Windows `<rootDir>` pattern expansion misreads the `.release` path. Use explicit portable patterns:

```powershell
node K:/floorplan-gen/node_modules/jest/bin/jest.js --runInBand --testMatch '**/components/workspace/tests/live-checkpoint-*.test.ts' --modulePathIgnorePatterns 'artifacts'
node --test mcp/tests/live-checkpoints.database.test.mjs
node K:/floorplan-gen/node_modules/typescript/bin/tsc --noEmit --incremental false
```

Roll out Phase 1 first, then internally enable the viewer/checkpoints after applying the migration and scheduling cleanup. Keep external rollout disabled until full combined ownership, reconnect, WebGL, frame-time and dirty-editor acceptance checks pass.

## Changed files

- `app/api/live-agent/checkpoints/[runId]/route.ts`: authenticated private read endpoint.
- `app/internal/live-agent-fixture/page.tsx`, `components/live-agent/CheckpointFixtureViewer.tsx`: development fixtures.
- `components/live-agent/LiveAgentWatchViewer.tsx`: dedicated read-only viewer, activity rail slot, follow and inspection controls, 2D navigation, WebGL fallback.
- `components/workspace/3DScene.tsx`: opt-in camera preservation and user orbit callback.
- `components/workspace/EditorPreview.tsx`: opt-in frame-loop suspension.
- `components/workspace/export/PrintableFloorPlan2D.tsx`: optional entity highlights and stable viewport bounds.
- `lib/live-agent/checkpoint-types.ts`, `checkpoint-client.ts`, `checkpoint-fixtures.ts`, `checkpoint-validation.ts`, `checkpoints.server.ts`: checkpoint contract, incremental client coordinator, fixtures, limits and private writer.
- `supabase/migrations/202612010002_live_agent_checkpoints.sql`: private storage/RLS, atomic write and cleanup.
- `components/workspace/tests/live-checkpoint-client.test.ts`, `live-checkpoint-route.test.ts`, `mcp/tests/live-checkpoints.database.test.mjs`: client/route/hook/database tests.
- `docs/LIVE-AGENT-PHASE-2.md`: this integration handoff.
