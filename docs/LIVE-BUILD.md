# Live 2D builds

Use the existing Supabase migrations for agent runs, checkpoints and event summaries. Enable `LIVE_AGENT_SYNC`, `NEXT_PUBLIC_LIVE_AGENT_SYNC`, `LIVE_AGENT_CHECKPOINTS` and `LIVE_AGENT_CONTINUITY` with the value `true` on the deployment serving the MCP and viewer. Rebuild after changing public variables.

## Start a session

- For new builds, use `plan_workspace_design`. Open the returned `watch_url` and pass `build_request_id` as the first preview's `request_id`. Use the identical preview input for its save. A changed proposal needs a fresh request ID and its own watch URL.
- For edits, use `get_project` with `watch_live: true`. Open the project watch URL and pass the returned `build_request_id` as `live_request_id` to `preview_changes`. Omit that field when applying changes. The project viewer follows subsequent runs for that project.
- Pass the planning `run_id` to schema, catalog search and guidance tools for activity summaries. No raw tool arguments are broadcast.

## Project canvas

All drawing happens in the existing editor canvas at `/projects/<projectId>`. For a new design, the server reserves the build UUID for the new project. Until the first save, the signed-in owner can view its checkpoints without creating a project row. A successful save uses that UUID and opens the standard 3D workspace after playback. Existing-project runs use the existing project ID throughout.

The signed-in dashboard attempts to open a named project tab on new runs. Allow pop-ups for the RoomSketch origin to enable this. If blocked, use the Watch live link. An open editor listens for matching projects, and the browser lock prevents an automatic launch from reloading that tab.

Geometry arrives in authenticated draft checkpoints. Several operations may arrive together. Cursor labels describe placement types. Manual pan or zoom pauses camera following. Use Follow AI to resume. Unsaved local edits, recovered drafts and revision conflicts prevent automatic takeover. Replay plan in 2D in the Architect menu draws the current plan and switches to 3D without writing a revision.

## Verification

Open a saved project, select Architect, then Replay plan in 2D. Check that its URL stays unchanged and the editor switches to 3D on completion. Use a preview-only MCP edit to verify that draft changes appear on the matching project alone. Return to editing to discard the preview from the screen.
