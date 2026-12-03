# Architect activity and workspace controls

Integrated into the active checkout at `F:/floorplan-gen`. Existing rendering and OAuth edits are preserved. Architect uses the shared authenticated live-agent feed.

## Behavior

- The dashboard has an Architect launcher. The editor has a floating Architect overlay that does not reserve layout space or resize the canvas. Both read the existing owner-authenticated live run feed; editor activity is scoped to the open project (unsaved editors show unsaved builds).
- Activity, Decisions and Checks display persisted, sanitized server observations and separately labeled agent summaries. Session selection, timestamps, elapsed time, safe operation counts, saved revisions, errors and Watch build links use existing run data. There are no fabricated tool calls or pretend chat submission controls.
- Incremental event reads catch up on sequence changes, reconnect, focus and visibility. Reads never overlap, pause in hidden tabs, deduplicate repeated/out-of-order events and retain at most 500 events in memory. The existing shared activity store still owns the only private Broadcast subscription.
- 3D / 2D / Split tabs sit above inspection controls. The same modes are available in the draft viewer. Editor canvases stay mounted when hidden, 3D rendering is suspended in 2D mode, and switching layout does not change project geometry or save state. The floating action toolbar moves to the lower right to leave the view tabs visible.
- Solid / Cutaway / X-Ray shows only the active choice when collapsed. Hover expands the remaining choices with a slide transition; selection or pointer exit retracts them after 650 ms. Touch can open the selector, keyboard focus keeps options available, Escape retracts them, and reduced-motion settings disable the transition.
- Architect is a nonmodal panel: users can keep interacting with the workspace. Escape and close return focus to its launcher. The panel overlays the canvas on desktop and narrow screens; tabs remain inside the viewport. Opening and closing the panel leaves the canvas bounds unchanged.

## Files

- `components/live-agent/ArchitectAgentMenu.tsx` and `.module.css`: dashboard launcher/editor overlay and confirmed activity presentation.
- `lib/live-agent/{architect-activity,useRunEvents}.ts`: project scoping, safe feed mapping, bounded event merge and incremental reads.
- `components/agent-activity/AgentActivity.tsx`: dashboard entry point.
- `components/workspace/WorkspaceViewTabs.tsx`: keyboard-accessible layout tabs.
- `components/workspace/CompactInspectionModes.tsx` and `.module.css`: hover/touch/keyboard inspection selector.
- `components/workspace/{FloorPlanEditor,InspectionToolbar}.tsx`: editor layout and control integration.
- `components/live-agent/LiveAgentWatchViewer.tsx`: draft split view and shared controls.
- `mcp/tests/architect-activity.test.ts`: scope isolation, event replay/order/bounds and safe public presentation.

## Verification

- 54 tests passed across new Architect activity tests plus existing activity-client, continuity and MCP protocol suites.
- TypeScript passed; targeted ESLint passed for all modified/new activity and inspection components. The large editor retains its existing unrelated lint debt.
- Local headless Chrome with an isolated profile and intercepted fixture feed verified panel open/close, confirmed event cards, 3D/2D/Split switching, hover expansion, delayed retraction, active Cutaway retention, keyboard Home/End tab navigation, and a 390 px viewport. The selector expanded from approximately 79 px to 254 px and retracted to the active label width after pointer exit.
- Browser screenshots and output are in ignored `artifacts/architect-workspace-ui/`. Logs pictured there are test fixtures, not a real account build. The tracked local preview server was stopped after checking.
- Production webpack build passed with non-secret fixture Supabase/payment-webhook configuration. No hosted account or database was used for the UI verification.

The existing live-agent server/client flags still control real activity availability; when disabled, the menu displays an honest unavailable state.

## Enabled logging

On 3 December 2026, the approved `202612010001_live_agent_runs.sql` and `202612020002_live_agent_event_summaries.sql` migrations were applied atomically to the configured Supabase project. REST visibility, owner RLS, anonymous read denial and privileged RPC denial for browser roles were verified.

Local `.env` enables `LIVE_AGENT_SYNC`, `NEXT_PUBLIC_LIVE_AGENT_SYNC` and `LIVE_AGENT_CONTINUITY`; other environment values are preserved. The hosted MCP server is configured with the two server logging flags and restarted from the existing production deployment, without uploading local source changes. Future agent builds can create real activity; earlier builds are not backfilled.

Overlay browser verification found identical canvas bounds before/after opening (`x=68`, width approximately `765 px` at a 1500 px viewport). At 390 px, the panel spans x=12 to x=364. Updated screenshots are in ignored `artifacts/main-qa` beneath the isolated UI worktree.
