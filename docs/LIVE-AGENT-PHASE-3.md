# Phase 3 implementation and integration

Baseline: production checkout `12ecf4781d3f20fbc12a384337dea18bec67ae56` (clean when verified).
Branch: `codex/live-agent-phase-3`, isolated checkout `.release/live-agent-phase-3`.
Shared requirements: `K:/floorplan-gen/docs/LIVE-AGENT-WORKSPACE-PLAN.md`.
No deployment, migration application, or production feature enablement is part of this change.

## Modules

- `lib/live-agent/continuity-validation.ts`: optional strict metadata, bounded observed effects/checks,
  allowlisted safe argument counts, public summary sanitization, trusted conversation URL validation.
- `mcp/live-agent-linking.ts`: authenticated admission and observed event recording through a transactional
  storage interface. Checks ownership, credential scope, immutable target, base revision, expiry, terminal
  state and receipt fingerprint. Omitting metadata preserves the existing call path.
- `lib/live-agent/timeline-presentation.ts`: normalized ordered timeline, duplicate suppression,
  100-row presentation bound, Activity/Decisions/Checks filtering and last confirmed activity.
- `components/live-agent/RunTimelinePanel.tsx`: panel for Phase 2's `activityRail` slot. Does not own
  subscriptions, geometry, viewport state, editor drafts, or autosave. Client pauses retain confirmed data.
- `mcp/tests/live-agent-continuity.test.ts`: fixture transactions, multi-call and compatibility coverage.

## Phase 1 MCP extension point

Add optional `run_metadata: runMetadataSchema.optional()` to compatible MCP input schemas. Do not add it
inside `build_json` or any signed preview/write binding. Extract it before passing existing arguments to
the underlying tool. Do not change `request_id`, preview signatures, operation hashes or write safeguards.
Advertise this optional capability only after persistence and entry-point wiring land.

Transport example:

```json
{
  "run_metadata": {
    "run_ref": "12345678-1234-4123-8123-123456789abc",
    "decision_summary": "Keep the entrance clear for access."
  }
}
```

The reference is a server-issued run UUID, never authority. The first accepted call uses Phase 1's
`beginBuildRun`, and its response can return that run reference. Later calls explicitly link it.
No project-name, time-window or geometry similarity matching is permitted. New attempts receive new runs;
identical retries reuse their request ID. Receipt uniqueness includes the stage because a preview and
save may legitimately share a request ID. Changed arguments with the same request ID/stage conflict.

The host runs normal authentication and authorization, then `linker.admit(metadata, context)` **before**
tool work. Call `linker.record(metadata, context)` only after observing the milestone. Pass the actual
saved revision from the authoritative write result for stage `save`; never emit a save on client intent.
`currentRevision` is the authenticated revision observed before the work; `committedRevision` is the
result observed afterwards. All revisions use production UUID strings, with `null` for an unversioned base.
The existing optimistic revision check still decides whether a write succeeds.

Construct contexts server-side: principal, required tool scope, immutable target/base, actual request ID,
stage and a server hash of the exact tool input excluding `run_metadata`. A summary change during a retry
does not rewrite its first persisted summary. Scope is checked again even when a receipt already exists.
Never pass raw input JSON into `observed`. Construct effects from verified outcomes, checks from the
validator results, and safe arguments from the explicit counts/booleans/enums allowlist.

`signal` is accepted only on a signal event, with the host requiring write authorization for cancellation
or abandonment. It marks this attempt terminal; it cannot undo an already committed write or interrupt an
in-flight authoritative write. Replays of the same signal deduplicate; a changed signal conflicts.

## Pending production persistence adapter

`ContinuityStore` has a serialized transaction contract; the test implementation is deliberately a fixture.
It is **not** a production repository. Phase 1 owns schema/RPC and entry-point integration. Supabase REST
calls cannot implement callback transactions: use an atomic service-role-only Postgres RPC (moving the
same admission/receipt checks into SQL), or a database transaction adapter with a real row lock.
Do not approximate this with independent select/insert/update REST requests.

Required persistent semantics:

1. Owner-filter run lookup and lock it. Authenticate the principal on every linked call. RLS must continue
   to deny other owners in authenticated reads, and service-role RPCs must not be callable by clients.
2. Preserve an immutable initial target and base revision. Phase 1's display `project_id` may change from
   null to the saved project; it cannot replace the initial binding used to authorize create-save retries.
   Map active Phase 1 phases to `active`; preserve saved/inactive and explicit cancellation/abandonment reasons.
3. Persist unique `(run_id, request_id, stage)` receipts with server fingerprint, bounded summary, event sequence
   and terminal status in one transaction. Keep fingerprints and internal request IDs out of the UI feed.
4. Link the actual save credential/request/hash to reconciliation. Phase 1's initial request ID is insufficient
   when a linked later save uses a different request ID or credential. Verify the authoritative operation
   receipt's owner, project and revision before marking the run saved; never trust `committedRevision` alone.
5. Owner-only feed reads can include bounded summary fields. Broadcast must remain limited to run ID,
   sequence, phase, checkpoint version and committed revision. No decisions, arguments or entity lists there.
6. Preserve committed-write success when optional observation fails. Do not swallow admission/auth/metadata
   failures before work. Reconcile a missing saved event from the existing authoritative operation receipt.
   A successful write must never be retried as a new mutation merely because optional event delivery failed.

The current `record` contract supports idempotent replay of an existing event. Missing-event recovery after
a crash needs the receipt-verified Phase 1 reconciliation path above, including expired/terminal runs.
Do not treat a caller-supplied revision as evidence for that recovery.

## Phase 2 panel composition

Pass `<RunTimelinePanel ... />` into `LiveAgentWatchViewer.activityRail`. The Phase 1 Watch page owns the
authenticated run feed and its single subscription/poll fallback; the panel consumes normalized entries:

```ts
type TimelineEntry = {
  runId: string;
  sequence: number;
  stage: string;
  confirmedAt: string;
  observed: ObservedSummary;
  agentSummary?: string;
  committedRevision?: string;
};
```

Map persisted Phase 1 event sequence/time and Phase 3 summary columns to this shape; do not map Broadcast
notifications directly. Checkpoint downloads and geometry stay in Phase 2. The panel labels agent rationale
separately from verified effects. It displays bounded affected IDs, safe arguments, elapsed time, checks
and recoverable error codes. Errors use safe fixed codes rather than raw exception messages.

Only populate `trustedConversationUrl` from a trusted integration; the metadata schema rejects URL fields.
The panel permits only HTTPS `claude.ai/chat/<uuid>` URLs without query, fragment or credentials.
No trusted URL means no Continue in Claude link. The URL shape check does not establish provenance.
Agent summaries are public prose, not reasoning traces; pattern redaction is defense in depth, not a proof
that arbitrary free text contains no secrets. Do not send private reasoning or credentials into this field.

## Flags and rollout

The server helper defaults off and requires both `LIVE_AGENT_SYNC=true` and `LIVE_AGENT_CONTINUITY=true`.
The host should gate panel composition with `NEXT_PUBLIC_LIVE_AGENT_CONTINUITY=true` after the Phase 1
client flag is enabled. No flags are enabled by this change. Keep Phase 3 off until the production adapter,
owner-isolation database tests, MCP wiring and authenticated feed mapping have landed.

## Local verification

From the isolated checkout, installed packages resolve from the parent workspace. The baseline Jest
`<rootDir>` test glob has a Windows mixed-separator issue under `.release`; the explicit glob avoids it:

```powershell
node K:/floorplan-gen/node_modules/jest/bin/jest.js --config mcp/jest.config.cjs --runInBand --testMatch '**/mcp/tests/{live-agent-continuity,protocol,reliability,revisions}.test.ts'
node K:/floorplan-gen/node_modules/typescript/bin/tsc --noEmit --incremental false
node K:/floorplan-gen/node_modules/eslint/bin/eslint.js mcp/live-agent-linking.ts lib/live-agent/continuity-validation.ts lib/live-agent/timeline-presentation.ts components/live-agent/RunTimelinePanel.tsx mcp/tests/live-agent-continuity.test.ts
```

Tests cover legacy/disabled calls, an explicitly linked preview/revision/validation/save sequence,
concurrent duplicate receipts, replay after save, changed-request conflicts, owner/scope/target denial,
new builds without project rows, unknown/malformed/stale refs, separate competing attempts,
cancel/abandon, expiry, rejected writes without saved events, unchanged signing checks, bounded public
summaries, credential/private-content removal, ordered reconnect presentation, URL validation and paused UI.
Live database isolation/reconciliation and an end-to-end linked MCP sequence remain integration gates.
