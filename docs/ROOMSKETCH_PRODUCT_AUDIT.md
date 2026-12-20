# RoomSketch product and engineering review

20 December 2026 · Local working tree based on `df16d35` · Connected MCP 0.3.0, build `cc766c1`

## Decision

**Prioritize the journey from a measured room to a decision someone else can review.** RoomSketch already combines a calibrated drawing, editable furnishings, a walkable scene and an assistant that can stage changes before saving. The biggest opportunities are making those capabilities easy to find, keeping measurements and views consistent across surfaces, and making the result easy to compare and share.

Start with the shared viewer, settings and plan messaging. Then ship one complete workflow for a person deciding whether their furniture fits. It exercises nearly every important system without requiring a large building, a new rendering engine or a multiplayer editor.

| Priority | Action | Reason | Relative effort | How to accept it |
|---|---|---|---|---|
| 1 | Correct public plan framing | Recipients can see an off-centre or clipped plan | Small | Bounds match the intended fit on translated plans |
| 2 | Make settings persist and report failures | The current save path appears disconnected | Medium | Reload preserves choices and a rejected save is visible |
| 3 | Align free-access copy | The same page can promise two different limits | Small | Every flag combination displays one consistent offer |
| 4 | Make catalog batching the standard assistant path | Measured 67% lower median elapsed time for three needs | Small | Same ranked IDs, one request, measured end-to-end |
| 5 | Expose a guided fit check and a visual comparison | Turns attractive layouts into practical decisions | Medium–large | A new user can verify, compare and share a layout unaided |
| 6 | Reduce cold 3D stalls and MCP response size | Both can interrupt longer projects | Medium–large | Repeatable cold/warm traces and response budgets in CI |

Effort is relative to the code touched. The ordering reflects likely user impact and confidence, without usage analytics or staff estimates.

## 1. Findings to fix first

### Shared plans use two scales

The [public viewer](../components/dashboard/PublicFloorPlan2d.tsx#L13) fits and centres content at 50 pixels per metre. [draw2D](../components/workspace/2dDraw.tsx#L258) draws with the [editor constant](../components/workspace/lib/constants.tsx#L1090) of 40. The share view passes the fit zoom directly into this drawing path.

For a 10 m wide plan starting at x = 0 in a 1,080 px canvas with 40 px padding per side, fit selects zoom 2. The intended 1,000 px span draws at 800 px, leaving margins of 40 and 240 px. Move the origin to x = 10 m and the first edge lands at −160 px. This is a camera calculation error. It does not change stored dimensions. These are calculated examples, pending browser reproduction.

**Fix** by importing the same scale and sharing world-to-screen transforms. Test positive and negative origins, polygon bounds, stacked floors, furniture extending outside a room, resize and pointer-centred zoom. Compare projected bounding boxes within 1 CSS pixel after accounting for device pixel ratio. Keep a screenshot fixture with a deliberately offset plan.

### Settings can fail silently

[DashboardClient](../components/dashboard/DashboardClient.tsx#L220) provides no save callback. [SettingsPanel](../components/dashboard/SettingsPanel.tsx#L151) falls back to PATCH /api/settings, ignores the response status and logs thrown errors only to the console. No matching route or rewrite was found in this tree. The form starts in metric. Trace calibration and quantities explicitly use metres even though preferences offer feet and inches.

**Fix** by wiring a persisted preference read/write path and displaying pending, saved and retry states. Separate any account email change from ordinary display preferences. Keep canonical geometry in metres. Convert only on input and display, include units in exports and show rounding. Test 10 ft → 3.048 m → 10 ft, switching units twice, failed requests, and a fresh browser session. Until connected, label the supported units accurately.

### Access promises depend on different switches

[RoomHero](../components/landing/RoomHero.tsx) says one free project when waitlist mode is off. [Pricing](../components/landing/Pricing.tsx#L105) renders [unlimited development access](../components/ui/FreeAccessPanel.tsx) when the payment gate is off. Both messages can appear together. This is a conditional source finding, independent of which flags production currently uses.

**Fix** by deriving hero, pricing, dashboard quota, export messaging and assistant capabilities from the same effective entitlement rules. Add a small matrix for waitlist, open development, free and paid accounts. Test the last available project slot, archive and restore. Avoid promising unlimited access in durable marketing copy when it depends on a temporary flag.

## 2. Who benefits and where the workflow breaks

| User and decision | Existing leverage | Next useful capability | Evidence of success |
|---|---|---|---|
| Renter choosing a sofa | Measured rooms, furniture footprints, catalog dimensions, 3D walk | Enter exact product dimensions, show clearance and the narrowest doorway on a selected route | User can explain why the sofa fits or where it conflicts |
| Homeowner comparing renovations | Calibrated tracing, multiple floors, alternatives, quantities | Aligned before/after overlay with changed walls, area and optional cost delta | Choose A or B without overwriting either |
| Interior designer requesting approval | Materials, views, pinned comments, share links | Revision-specific review link, selected cameras, decision history and unresolved items | Reviewer can identify the exact version they approved |
| Office planner checking capacity | Office templates and finishes, object counts, circulation review | Seats per zone, user-defined aisle targets, item schedule | Reconcile the seat count with visible desks and exceptions |
| Property presenter | Cutaway, walkthrough, public plan, snapshots | Guided camera sequence, consistent day lighting and lightweight mobile fallback | Recipient opens a legible first view without learning camera controls |
| Assistant-driven designer | Scoped schemas, catalog batches, preview receipts, revision checks and undo | Plain-language change summary with links to affected rooms and unresolved checks | Saved revision matches preview and preserves unrelated work |

**Best initial audience** is people furnishing real spaces and designers supporting them. A furniture-fit task has a clear outcome and low setup cost. Treat construction documentation and regulated approval as separate future scopes. The existing route checks are geometric aids. Model furniture delivery separately from final placement because turns, tilt, packaging and assembly change the answer.

## 3. Design and usability

Visual observations use saved [landing](../artifacts/hero-desktop.png), [dashboard](../artifacts/dashboard-editor-theme.png) and [split editor](../artifacts/render-responsiveness/hardware/scene.png) captures. These local artifacts may differ from the current UI and may be absent from a fresh clone.

**Landing and first use.** The illustrated cutaway and “Draw your plan. Walk it in 3D” explain the product quickly. Keep the illustration, then open the same room as a real editable example. The [primary action](../components/landing/StartSketchingCta.tsx) expands into Sign in and Sketch and moves focus to Sign in. Test a direct guest start with sign-in secondary. Offer three starts based on intent — draw a room, trace a plan, try a furnished example. Explain device-only storage before meaningful work. Measure first valid room and first successful save alongside CTA clicks.

**Dashboard.** The captured quick starts mix plan drawings and perspective renders. The recent cards use generic descriptions. Give templates consistent camera angles, dimensions and room counts. Put last modified, floor count and access status on recent cards. Separate opening a project from publishing to Community. The [Shared tab](../components/dashboard/CollectionsPanel.tsx#L314) advertises future collaboration. Replace the placeholder with useful links to projects awaiting review, or hide it until available.

**Editor.** In the estate capture small room names compete with markers, and the sun panel covers much of the right-hand scene. Keep split view and the synchronized model. At low zoom prioritize selection, major rooms and issues, then reveal secondary labels as space permits. Use collision-aware text placement and move full names to focus/hover and the room list. Let the selected object remain visible when a panel opens. Collapse unrelated camera and lighting controls while drawing. Keep undo, active floor, active tool and save state persistent.

**Accessible editing.** [TraceImport](../components/workspace/TraceImport.tsx#L69) computes calibration points from pointer coordinates. Keyboard activation alone cannot select arbitrary pixels reliably. Add a focusable crosshair with arrow-key nudge, numeric endpoints, zoom and spoken point confirmation. Provide a synchronized object list with editable position, dimensions and rotation. Check focus return, Escape, visible focus, reduced motion and non-colour issue indicators. Test at 200% zoom and with keyboard only. This review did not establish accessibility conformance.

**Mobile.** Prioritize viewing, measuring, pinning and approving. Default to one view at a time on small screens, retain camera state between switches and use a collapsible bottom sheet. Test a 390 px wide phone, landscape, touch pan versus selection, the software keyboard and a device without usable WebGL. Prior dialog-fit checks cover only a subset of this workflow.

## 4. Practical improvements and missing workflows

1. **Check fit.** Reuse the shared-wall, opening, stair and route checks described in [reconstruction repairs](MCP_RECONSTRUCTION_REPAIRS.md). Let a user select a destination and clearance target. Mark the narrowest point on the plan, show measured and desired gaps and offer a reversible move. Distinguish a measured conflict from an unknown asset footprint. Never silently resize a product to make it fit.
2. **Validate the input.** Two-point tracing already exists. Add a second independent known length and show the discrepancy before drawing. Flag skewed scans and let users correct rotation or repeat calibration. Preserve the source scale and manually confirmed dimensions when an assistant suggests changes.
3. **Compare and recover.** [PracticalTools](../components/workspace/PracticalTools.tsx#L170) already supports 20 named alternatives, five automatic recoveries and a change list in this browser. Add linked cameras, an overlay and an explicit option to promote a local alternative to a cloud revision. Explain the difference between a local checkpoint, a saved revision and an assistant draft. Test device loss, sign-in handoff and a concurrent remote edit.
4. **Estimate quantities.** Current CSV measurements sum spaces, count overlaps separately and include shared boundaries in perimeters. Keep gross totals. Add distinct net floor coverage, unique wall runs and finish area by wall face with opening deductions. For two adjacent 3 × 4 m rooms sharing a 4 m wall, expect 24 m² floor area, 28 m summed perimeter and 24 m unique wall length. A wall with finishes on both faces still needs both faces priced. Add editable waste, unit rates and currency only once those quantities reconcile.
5. **Create a review pack.** [Pinned reviews](../components/workspace/ProjectReviews.tsx) and [multi-floor exports](../components/workspace/export/ExportPlanDialog.tsx#L334) are a head start. The PDF path rasterizes SVG to JPEG. Offer vector linework, selectable labels, scale bar, printed calibration line, revision, assumptions and a page of open decisions. Verify an exported 5 m line at 1:50 prints at 100 mm at actual size. Preserve SVG and lightweight image exports.

## 5. Live MCP performance

The connected service exposed 45 tools. Read-only probes used synthetic inputs and accessed no saved project. Timings measure elapsed time around each connector call, including transport and connector overhead. They are neither server CPU time nor production percentiles.

### Catalog benchmark

Three rounds used furniture queries **sofa**, **desk**, **wardrobe**, limit 3 each. Batch ran first in rounds 1 and 3 and last in round 2. Sequential totals sum the three individual elapsed times. The final captured responses matched on all nine ranked entries including metadata.

| Round | Sofa ms | Desk ms | Wardrobe ms | Sequential ms | Batch ms |
|---|---:|---:|---:|---:|---:|
| 1 | 1,041 | 966 | 961 | 2,968 | 1,090 |
| 2 | 968 | 1,161 | 1,001 | 3,130 | 994 |
| 3 | 1,014 | 976 | 991 | 2,981 | 985 |
| Median total | | | | **2,981** | **994** |

**Batching saved 1,987 ms per three-need lookup at the median, about 67%.** This compares against sequential calls only. The combined individual response lengths were 22,431 characters versus 21,821 batched, just 2.7% smaller. The main observed benefit is avoiding round trips. No concurrent load test was performed.

### Discovery cost

| Single probe | Elapsed ms | Serialized connector result, characters |
|---|---:|---:|
| get_capabilities | 1,182 | 22,121 |
| plan_workspace_design, text, modern, seed room-audit-01 | 1,698 | 23,533 |
| get_build_schema, add_room | 984 | 55,853 |
| get_build_schema, add_room, full=true | 1,255 | 216,545 |

Lengths use JSON.stringify on the returned connector object, including text and structured fields. They are not compressed network bytes or model token counts. Scoping removed about 74% of serialized characters. Full mode returns the complete build schema even when one operation is named. The [schema handler](../mcp/workspace-build.ts#L186) supports up to eight selected operation names, five batches and 100 operations per batch.

### What to optimize

* **Client first.** Keep discovery scoped, batch catalog needs by room and request details only for finalists. Cache stable schema fragments by schema hash, operation set and mode. Refresh on version change. Keep account entitlements, project data and receipts outside that cache. Measure calls per completed design and the percentage of multi-need searches using batches.
* **Trim repeated content.** Live schema responses carried identical structured result and data fields. [tool-response.ts](../mcp/tool-response.ts) can also repeat the value in text. Its 384 KiB guard checks the original value before wrapping. Introduce an opt-in compact response, preserve compatibility with text-only clients and test final serialized sizes. A schema summary with required fields and one valid example should be enough for most first attempts. Avoid repeating the entire design workflow in every tool description when the client reliably supplies shared instructions.
* **Profile before changing infrastructure.** [handler.ts](../mcp/handler.ts#L47) authenticates, creates a server and transport per request, handles the call and awaits mutation recording. [Observability](../mcp/observability.ts) already records tool outcome and elapsed time. Add phase durations, response bytes, cache state and operation count. Separate auth, registration, persistence, validation, rasterization and audit. Precompute static schema generation if it is material. Preserve request-specific principal isolation and durable mutation records.
* **Make evidence explicit.** Live capabilities reported schematic previews and required receipts, with editor_review_render disabled. Clearly label schematic versus native review and identify approximate furniture and stair geometry. Do not present schematic success as visual verification. Expose native review availability before expensive reference work. Keep preview → identical save → revision readback, with controlled retry on conflicts.
* **Handle large builds early.** The local handler limits request bodies to 256 KiB and build_json to 180,000 characters. Preflight the encoded request including escaping. Show the limiting constraint and a recovery path. Test a dense multi-floor design near both limits. Do not split an atomic save into silent partial writes.

**Next benchmark** should use isolated disposable fixtures and a dedicated test account. Run 30 or more trials per scenario per build, split cold and warm runs, then report median, p95, error rate, total bytes and tool calls to a verified result. Cover one-room creation, furnished apartment, multi-floor reference, stale revision, retry after lost response and export completion. Check preservation of untouched entities, no duplicate saves and the ability to undo. These write paths were intentionally excluded from the live audit.

## 6. Rendering, architecture and operations

The [existing hardware review](RENDER-RESPONSIVENESS.md) documented cooperative preparation, shader warmup, texture concurrency limits, material reuse and shadow invalidation. Its isolated development run on a GTX 1050 Ti recorded the following **longest individual tasks**, not page load times or new measurements.

| Initial | Cutaway | X-ray | Stacked full | Enable sun | Night |
|---:|---:|---:|---:|---:|---:|
| 1,722 ms | 116 ms | 90 ms | 3,021 ms | 66 ms | 108 ms |

**Focus on initial and stacked views.** Render the active floor first, prepare adjacent floors under an idle budget, cancel obsolete work on rapid mode switches and retain a usable plan while 3D prepares. Compare prewarming against memory pressure on integrated GPUs. Provide a user-selectable lightweight mode and retry after context loss. Track time to editable plan, first useful 3D frame, longest task, draw calls, GPU resource counts, interaction latency and memory after ten switches. A first experimental target is to halve the 3,021 ms stall on the same fixture and hardware without losing geometry or blocking 2D input.

**Maintainability.** [FloorPlanEditor](../components/workspace/FloorPlanEditor.tsx) spans 4,432 lines in this checkout. Start with shared coordinate transforms and hit testing, then extract tool-specific pointer handling behind tested commands. Use the same geometry fixtures across editor, public viewer, assistant preview and export. Refactor in small pieces while measuring drag latency and undo fidelity.

**Reliability and privacy.** Retain preview receipts, revision conflict checks, owner-scoped checkpoints and explicit publication. Add user-facing share expiry and revocation status where absent. Exercise revoked links, private comments, removed access, offline restores and exports after access changes in staging. Keep floor-plan contents, tokens and personal data out of performance logs. Verify export queue age and recovery time against the scheduled recovery worker.

**Release quality.** The checks workflow runs workspace tests, MCP tests and TypeScript. Add a production build check with test configuration, focused lint on changed files, and a small browser suite for guest drawing, settings persistence, public framing, keyboard tracing and PDF scale. Capture screenshots and performance traces on failure. Use a deterministic geometry assertion alongside visual comparisons.

## 7. Suggested delivery sequence

| Window | Deliverable | Decision gate |
|---|---|---|
| Weeks 1–2 | Shared scale, settings, access messaging, catalog client guidance and baseline instrumentation | No known mismatch across viewer, settings reload and plan copy. Catalog ranking stays identical |
| Weeks 3–6 | Guided calibrated room, fit overlay, accessible selection and mobile review | At least 4 of 5 first-time participants complete a measured room and identify a planted obstruction unaided |
| Weeks 7–10 | Visual alternatives, revision-specific review, compact MCP experiment and cold-scene improvements | Reviewers identify the correct revision. Compact responses preserve client compatibility. Same-hardware traces improve |
| After validation | Vector export, itemized estimates, team workflows and native review capacity | Prioritize using observed repeat use, reviewer demand and rendering cost |

These windows are a planning proposal. Team capacity and production baselines were unavailable. Defer a full rendering rewrite, real-time co-editing and a larger generic catalog until evidence shows those are stronger constraints.

**Primary measure:** percentage of new projects that reach a measured room, a placed object and a reopened save or reviewed share within seven days. Track guest and signed-in cohorts separately. Pair it with input-to-frame latency, failed saves, recovery success, preview-to-save conflicts, review completion and support reports of wrong scale. Compare manual and assistant-assisted paths separately.

**Usability study:** give participants a measured room, a door, a desk and two sofa sizes. Ask them to choose a layout, explain their clearance decision, save an alternative and send a review link to a second participant. Have the reviewer flag a change from a phone. Observe the first point of hesitation, mistaken saves, incorrect measurements and whether both people refer to the same revision.

## Evidence and limits

* Node 24.9.0. The first concurrent check timed out on one social PNG snapshot. Its isolated suite passed 13/13. A subsequent full workspace run passed 811/811 across 66 suites in 24.395 s. Track cold snapshot timing before changing the timeout.
* npm run test:mcp exited successfully. Its Node phase passed 32 tests and skipped loopback by default. Rerunning the compatibility file with ROOMSKETCH_TEST_LOOPBACK=true passed both tests, including real loopback HTTP. TypeScript with --noEmit --incremental false exited successfully.
* This review covers the existing modified working tree. The deployed MCP reported a different build identifier. Local implementation findings require deployment verification. Historical screenshots and traces informed design judgments. No fresh interactive browser walkthrough, production build, production analytics, user interviews, paid flow, live write or authenticated load test was performed.
* Proposed capabilities describe gaps in the reviewed workflows. Some underlying primitives already exist. Confirm discoverability and actual user demand before estimating a larger implementation.
