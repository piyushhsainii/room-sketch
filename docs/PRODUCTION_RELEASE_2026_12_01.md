# Production integration — December 1, 2026

This release merges the pending reconstruction, renderer, and application work onto production commit `c247f40`, preserving both histories. No existing commit is rewritten and no force push is required.

## Completion dates and recovery

- `663ce4b`: floor-plan reconstruction verification; author date November 30, 2026, at day precision. The commit message records that precision explicitly.
- `b1c798a`: multi-floor renderer and verification workspace; author date December 1, 2026.
- `665960c`: remaining application updates; integration date December 1, 2026. Unknown historical completion dates are not invented.
- The final merge uses its actual integration date. Existing production author and committer dates remain intact.

Before committing, a local all-refs Git bundle, source ZIP, hashes, source timestamps, and patches were saved under `artifacts/release-safety/20261201T105912Z`. These private recovery artifacts, browser profiles, dependencies, and environment files are excluded from Git and Vercel uploads.

## Behavior preserved during integration

Reconstruction changes add reference requirements, shared-wall compilation, opening and stair access checks, batch completion checks, and revision-bound review evidence. Renderer changes budget fixture lights, cache sun shadows during navigation, batch compatible static furniture, reduce preview glass render passes, cap resolution, and recover at reduced cost after context loss.

The merge retains production walk collision checks, arch geometry, roof previews, material tints, whole-building camera fitting and export roots, and efficient furniture contact shadows. Existing archetype layouts and their collision regression snapshots remain authoritative.

## Validation

The merged tree passed 217 workspace tests, 260 MCP tests, 18 snapshots, and 22 database/protocol tests with real loopback enabled. One optional MCP test is skipped. The optimized Next.js build and credential-free HTTP smoke checks passed. The latter verify OAuth discovery, sign-in handoff, origin checks, documentation, Connections, and the plugin ZIP without database writes.

The earlier controlled three-floor software-renderer benchmark reduced average draw calls from 5539.6 to 2115.8 and median frame time from 1194.3 ms to 375 ms. These are SwiftShader workload measurements, not hardware frame-rate guarantees. Final merged renderer evidence is retained locally under `artifacts/production-release/artifacts/render-performance/merged-release`.

## Operational follow-up

Migration `202611290001_mcp_refresh_retry.sql` was applied to production project `ctmmfotkfdktyhsccmqd` through the existing authenticated Supabase SQL editor on December 1, 2026. The column and function replacement committed in one transaction with bounded lock and statement timeouts. Verification confirmed the non-null timestamp/default, advisory locking, 30-second retry window, and denied execution for `anon` and `authenticated`. No user projects were changed. The CLI account lacked access to this project, but the browser session had the correct access. As with the earlier manual OAuth rollout, migration bookkeeping must be reconciled before a future automated database push; this production database has no CLI migration-history table.

Vercel deployment `dpl_Ehf6BxVNAvkxotykUAyowq7MqGT9` reached Ready and owns `https://roomsketch.vercel.app`. An authenticated live MCP capabilities call confirmed application commit `98a4d35a4dd80774a199ca6a35c79dde0face4eb`, build contract `workspace-build-v2`, and renderer `physical-walls-v1`. The final merged browser run loaded one, three, and eight floors with no asset fallbacks or unexpected context losses. The three-floor run refreshed cached shadows after an edit and recovered a deliberately lost context with four lights and DPR 1. The eight-floor run used twelve lights and no steady offscreen draws.

The optional native WebGL review worker also requires its documented deployment configuration. When unavailable, review evidence must remain explicitly unavailable rather than being reported as a successful native review.
