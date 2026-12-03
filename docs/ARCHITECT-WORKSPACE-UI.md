# Architect activity and workspace controls

Implemented on `codex/architect-workspace-ui` from verified production `49ac48f`, in the isolated `.release/architect-workspace-ui` checkout at the repository's current `F:` location. Existing main-checkout rendering and OAuth edits are untouched. No deployment or database change is included.

## Behavior

- The dashboard has an Architect launcher. The editor has a collapsible Architect side panel. Both read the existing owner-authenticated live run feed; editor activity is scoped to the open project (unsaved editors show unsaved builds).
- Activity, Decisions and Checks display persisted, sanitized server observations and separately labeled agent summaries. Session selection, timestamps, elapsed time, safe operation counts, saved revisions, errors and Watch build links use existing run data. There are no fabricated tool calls or pretend chat submission controls.
- Incremental event reads catch up on sequence changes, reconnect, focus and visibility. Reads never overlap, pause in hidden tabs, deduplicate repeated/out-of-order events and retain at most 500 events in memory. The existing shared activity store still owns the only private Broadcast subscription.
- 3D / 2D / Split tabs sit above inspection controls. The same modes are available in the draft viewer. Editor canvases stay mounted when hidden, 3D rendering is suspended in 2D mode, and switching layout does not change project geometry or save state. The floating action toolbar moves to the lower right to leave the view tabs visible.
- Solid / Cutaway / X-Ray shows only the active choice when collapsed. Hover expands the remaining choices with a slide transition; selection or pointer exit retracts them after 650 ms. Touch can open the selector, keyboard focus keeps options available, Escape retracts them, and reduced-motion settings disable the transition.
- Architect is a nonmodal panel: users can keep interacting with the workspace. Escape and close return focus to its launcher. The panel overlays narrow screens; tabs remain inside the viewport.

## Files

- `components/live-agent/ArchitectAgentMenu.tsx` and `.module.css`: dashboard launcher/editor dock and confirmed activity presentation.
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
