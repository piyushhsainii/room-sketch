# Verification Campus

Atrium Works is a synthetic three-floor regression workspace: 25 spaces, 70 furniture items, U and L stairs, reversed polygon edges, partial shared walls, open gallery zones, terraces, and four roof sections. It is not a reconstruction of the supplied house photo.

The repaired engine validates 14 architectural/catalog requirements, six requested routes with 0.8–0.9 m clearance, and automatic access to all 25 spaces. The positive fixture must pass. The test suite deliberately removes a shared passage, inserts a partition across entry circulation, reverses a stair, and removes a required workstation; each must fail readiness.

Run from the repository root:

```powershell
node scripts/create-verification-campus.cjs
node scripts/verify-reference-reconstruction.cjs examples/verification-campus.build.json
node node_modules/jest/bin/jest.js --config mcp/jest.config.cjs --runInBand
npm run build
node scripts/review-verification-campus.cjs
```

The last command needs Chrome and local process/network access. It starts a production server and an isolated headless browser, captures cutaway, eye-level and exterior views for each floor, records asset fallbacks, then stops those processes. It uses the bounded `MCP_WEBGL_REVIEW_TIMEOUT_MS=60000` setting for the complete building; the normal worker default remains 21 seconds. It makes no account writes. Read the actual evidence before treating visual review as successful.

`verification-campus.build.json` exercises single-source shared openings and open zones on the repaired engine. `verification-campus.compatibility.json` adds explicit passage cuts on both wall representations and represents galleries with ordinary walls for the older hosted contract. It also orders explicit outdoor objects before legacy automatic completion. These compatibility measures are not substitutes for deploying the repaired engine.

Private editable copy: https://roomsketch.vercel.app/projects/08e94347-ffa8-4a97-8897-8770c1f95ee1

Verified saved revision: `a94aabf3-178c-4e08-8e72-5163b88bf66f`. The hosted copy has 9/8/8 spaces, 27/22/21 furniture items and 1/1/0 stairs. No public sharing was enabled. Its schema and schematic renderer still use the old service; this saved copy does not establish that the deployed application contains the local fixes.

Evidence is under `artifacts/mcp-reference-audit/rendered/verification-campus.build/`, `artifacts/verification-campus/saved-workspace.json`, and `artifacts/verification-campus/native/`. Test summaries are in `artifacts/mcp-reference-audit/campus-*-tests.json`.

This demonstration exposed and fixed additional failures: automatic completion ran before later atomic batches, creating unwanted outdoor surfaces; circulation sampling missed clear perimeter routes around a large stair; polygon-label font loading could suspend the complete native scene; an automatic eye-level camera could look through the stair itself. Completion now runs once after every batch, circulation also samples room perimeters, polygon labels use a bundled font inside their own tracked Suspense boundary, and review cameras prefer entrances and circulation spaces. Renderer failures report the stalled stage and page state instead of only a generic timeout.
