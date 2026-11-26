# Production OAuth rollout

On 27 November 2026 the integrated release c16323d was pushed to master, preserving the existing production community commit. Vercel deployment AsbXf8SyJ9htzCurAGDxzNuwYV1A completed successfully and was assigned roomsketch.vercel.app.

Production configuration now includes MCP_CONNECTOR_OAUTH=true and NEXT_PUBLIC_MCP_URL=https://roomsketch.vercel.app/api/mcp. MCP_ENABLED was already enabled. Existing service credentials were retained.

With explicit owner approval, the two OAuth migrations 202611230001_mcp_oauth.sql and 202611260002_mcp_connector_oauth.sql were applied through the production Supabase SQL editor in one transaction. Supabase reported success. Their schema and function definitions were applied manually, so verify migration bookkeeping before a future automatic database push. Other feature migrations were not applied during this OAuth rollout.

Live verification returned HTTP 200 for authorization-server discovery and both protected-resource discovery paths. An unauthenticated MCP POST returned HTTP 401 with resource_metadata. Dynamic registration of a native loopback client returned HTTP 201. The actual Codex login command progressed through CIMD discovery to the RoomSketch sign-in page with PKCE and the correct resource audience.

Final account sign-in and OAuth consent require the project owner's action. Token exchange and a connected tool call remain to be verified after that approval.
