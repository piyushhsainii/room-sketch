# RoomSketch live agent workspace

## Shared contract

- Use Postgres as the source of truth, private Supabase Broadcast as a notification, and authenticated RoomSketch endpoints for reads. Use one connection per active tab. On reconnect, tab focus, or a sequence gap, fetch current state. Degrade to bounded polling while disconnected.
- Each run has a server-issued UUID, owner, nullable project ID, saved base revision, phase, monotonically increasing event sequence, checkpoint version, and timestamps. Derive scope from server authentication. Publish only a run ID, sequence, phase, and optional checkpoint version or committed revision. Keep geometry, credentials, and raw payloads out of Broadcast. Expire idle runs and clean up old checkpoints.
- A run is not a project. Preview snapshots live outside project history, quota, and autosave. Existing signed preview, entitlement, optimistic concurrency, and idempotent atomic write checks remain authoritative. A completion event follows the committed revision and deduplicates replays.
- Work from the current RoomSketch production baseline in separate isolated checkouts within `.release`. Preserve the user's dirty main checkout. Land phases in order behind independent flags. Keep integration changes coordinated through the Phase 1 server and workspace extension points.

## Phase 1 — Live activity and saved updates

1. Define run phases for preparing, building, validating, preview ready, saving, saved, needs attention, conflict, and inactive. Store ordered, sanitized events and expose an owner-only run feed with incremental catch-up. Subscribe through private channel policies and test cross-account denial.
2. Instrument existing preview and save calls. Record a milestone only when the server observes it. Observe batch completion through a server hook that Phase 2 can extend with a checkpoint writer. Design for optional event publishing to fail independently of the underlying build. Tie saved notification to the committed revision with reconciliation when delivery fails.
3. Add dashboard AI Activity and project card badges. Provide a Watch build route for runs without a saved project. Reuse the existing editor dirty/base revision checks. Auto-load a committed revision in a clean editor and offer Review AI changes when edits are unsaved. Do not add a required MCP call or approval.
4. Test a new build without a project row, an existing project, duplicate and out-of-order events, reconnect, revision conflicts, disabled feature flags, and a draft preserved in another tab. Target first visible status within two seconds of an accepted tool call on a healthy connection.

## Phase 2 — Watchable 2D and 3D drafts

1. Store versioned private snapshots after completed meaningful batches and final validation. Reuse the server hook from Phase 1. Enforce snapshot limits, coalesce requests for newer versions, and clean up snapshots on expiration. Never place full geometry in a broadcast or dashboard card.
2. Build a RoomSketch split view with an activity rail and a large 3D / 2D canvas. Reuse existing viewport controls and renderers in a dedicated read-only view. Open at the latest checkpoint. Preserve camera, selected floor and inspection mode as geometry updates. Briefly highlight affected entities. Keep a functional 2D path if WebGL is unavailable.
3. Add Follow build, Resume following, and Back to editing. Manual camera or floor interaction pauses following while geometry continues updating. Pause expensive refreshes when the tab is hidden, skip superseded checkpoints, and keep canvas mount and asset caches stable.
4. Test a small interior and a two-floor fortress with rapid batches, slow downloads, hidden tabs, reconnects, WebGL loss and local edits in another tab. Verify visible checkpoints before the final save, no autosave side effects, no camera jumps, and frame time comparable to the same scene with sync disabled.

## Phase 3 — Decisions and cross-call continuity

1. Define an optional opaque run reference for compatible MCP clients. The server authenticates ownership and scope on every linked call. Bind runs to their target and base revision. Distinguish separate attempts from request retries. Never infer a merge solely from a project name or time window.
2. Link preview, revisions, validation and final save into the same timeline. Keep the current tool contract working when run metadata is omitted. Handle competing runs, stale base revisions, repeated receipts, cancellation or abandonment signals, and a browser reconnect.
3. Add Activity, Decisions and Checks tabs to the panel. Display verified effects, affected entities, safe tool arguments, elapsed time, and recoverable errors. Accept bounded agent-supplied rationale and label it as such. Omit private reasoning, credentials and raw tool payloads. Show last confirmed activity during client-side pauses. Add Continue in Claude only when a trusted conversation URL is available.
4. Test compatibility with the existing MCP client flow and a multi-call agent build. Verify one run for a linked sequence, isolation between owners, safe handling of malformed or stale IDs, sanitized decision text, and no change to preview signatures or write safeguards.

## Integration and rollout

Enable Phase 1 first. Then test the draft viewer internally before enabling checkpoints for users. Enable Phase 3 after validating legacy clients. Monitor event volume, peak connections, checkpoint size, time to first activity, reconnect recovery, revision conflicts, and 3D frame time. Gate production rollout on owner isolation, dirty-editor preservation, idempotency, and repeatable end-to-end verification.
