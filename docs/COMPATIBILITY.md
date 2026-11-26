# RoomSketch MCP compatibility

| Check | Status | Evidence |
| --- | --- | --- |
| Unauthorized challenge and OAuth metadata | Pass locally | Route tests and loopback fixture |
| Claude, ChatGPT, and Codex callback classes | Pass locally | Redirect allowlist and isolated registration tests |
| PKCE, single-use code, audience and refresh rotation | Pass locally | Route tests and isolated PostgreSQL functions |
| CIMD metadata validation and public-address-only fetch | Pass locally | Mocked network unit tests |
| Manual and OAuth bearer tools/list, read tool, preview, validation | Pass against the loopback fixture | `mcp/tests/compatibility.test.mjs` |
| Stateless GET returns 405 and POST client succeeds | Pass locally | Official MCP SDK integration and loopback fixture |
| Vercel deployment discovery and credentials | Pending | Run the script against the canonical URL after deployment |
| Claude.ai end-to-end connector login | Pending | Sign in with an authorized RoomSketch and Claude account |
| ChatGPT end-to-end developer connection | Pending | Add the server and verify the exact callback in the management page |
| Codex end-to-end CLI and IDE login | Pending | Complete consent in an authorized RoomSketch account |
| MCP Inspector end-to-end | Pending | Connect to the deployed server and preview a test project |

The workspace verification used isolated fixtures. See [connecting instructions](CONNECTING.md) for the checks that require a deployed URL and a test account.
