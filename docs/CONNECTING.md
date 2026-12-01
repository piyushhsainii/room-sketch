# Connect RoomSketch to MCP clients

Use the canonical HTTPS URL ending in `/api/mcp`. In the examples it is `https://roomsketch.vercel.app/api/mcp`. Replace it with the value of `NEXT_PUBLIC_MCP_URL` when using a different deployment.

## Deployment

1. Apply `supabase/migrations/202611190002_mcp.sql`, `supabase/migrations/202611230001_mcp_oauth.sql`, and `supabase/migrations/202611260002_mcp_connector_oauth.sql` in order. Apply each migration once. The last migration adds connector registration, metadata caching, and refresh tokens to the existing MCP tables and credentials.
2. Set `MCP_ENABLED=true` and `MCP_CONNECTOR_OAUTH=true` on the deployment. Connector OAuth defaults on in every environment. Set `NEXT_PUBLIC_MCP_URL` before building and use the same host for the Supabase login callback. Retain `MCP_OAUTH_SIGNING_KEY` across instances and releases for signed registrations and repeatable refresh credentials.
3. Keep the canonical production domain reachable by connector servers and users. `/api/mcp`, `/api/oauth/*`, `/api/mcp/oauth/consent`, `/.well-known/oauth-*`, `/mcp/authorize`, and the RoomSketch login flow need to work without a Vercel login. Standard Protection leaves production domains public. An OPTIONS allowlist alone only covers CORS preflight. [Vercel deployment protection](https://vercel.com/docs/deployment-protection) · [Vercel protection exceptions](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection)
4. Use `MCP_OAUTH_REDIRECT_URIS` for any additional trusted HTTPS callbacks, supplied as comma-separated exact URLs. The default allowlist covers `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`, `https://chatgpt.com/connector_platform_oauth_redirect`, callback-ID URLs under `https://chatgpt.com/connector/oauth/`, and native loopback callbacks. A portless loopback registration allows the client to choose its listener port while keeping the registered host and path.

Browser approval uses PKCE S256. Codes expire after two minutes. Access tokens last one hour and a refreshed connection requires renewed consent after up to 30 days. RoomSketch lists active connections with their renewal deadline in `/mcp` and revokes both access and refresh on disconnect.

### Environment URLs and connection reuse

Set these values independently for each deployment before building:

| Setting | Production | Local MCP server |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://roomsketch.vercel.app` | `http://localhost:3000` |
| `NEXT_PUBLIC_MCP_URL` | `https://roomsketch.vercel.app/api/mcp` | `http://localhost:3000/api/mcp` |
| Supabase Auth allowed redirect | `https://roomsketch.vercel.app/auth/callback` | `http://localhost:3000/auth/callback` |

Use the actual preview HTTPS host for a preview deployment. Production builds reject a loopback `NEXT_PUBLIC_MCP_URL`. Public environment variables are embedded at build time, so rebuild after changing them. A local page can still connect to the production MCP endpoint when that is the configured URL.

The MCP client's `redirect_uri` is separate from the RoomSketch login callback. Codex runs a local callback listener such as `http://127.0.0.1:65256/callback`, even when connecting to production. A page saying “RoomSketch connected. Return to Codex.” means the browser reached that listener. Preserve the registered client callback; replacing it with a RoomSketch URL prevents Codex from receiving the authorization code.

Refreshable OAuth now defaults on in all environments. Apply `202611290001_mcp_refresh_retry.sql` after the connector OAuth migration before deploying this version. Keep `MCP_CONNECTOR_OAUTH=true` (or unset); `false` explicitly selects legacy access without refresh. Keep `MCP_OAUTH_SIGNING_KEY` stable across instances and releases. Identical refresh retries return the same replacement credentials within 30 seconds; replay after that window still revokes the connection.

Credentials belong to the client's saved MCP connection and should be reused across chats until expiry or revocation. After upgrading a legacy connection, authenticate once to obtain refresh credentials. If every new chat still asks for browser authentication, verify that the client persists credentials and uses the same MCP URL and client registration. The server cannot persist credentials on the client's behalf.

## Claude.ai

1. Open **Customize → Connectors** and choose **Add custom connector**. In a managed organization, use an approved workspace connector or have the owner add it.
2. Set the name to **RoomSketch** and enter the canonical MCP URL. Choose **Sign in now** and either **Use Claude’s published identity** for CIMD or **Register automatically** for dynamic registration. Leave Client ID and Client Secret empty when using either option.
3. Select **Connect**, sign in to RoomSketch, and approve the connection. Enable it in a test chat and ask for RoomSketch capabilities. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

If Claude reports that it could not register, confirm that `/.well-known/oauth-authorization-server` returns JSON with `registration_endpoint` on the canonical host. Then confirm that `POST /api/oauth/register` accepts the exact callback displayed by Claude and returns 201. A 429 includes `Retry-After`.

## ChatGPT developer connection

1. If your workspace exposes Developer mode, enable it for the account used to build the connector. Open **Plugins** and choose **Add custom MCP server**. Older ChatGPT surfaces may call these **Apps** or **Connectors**. Enter the canonical URL and select OAuth.
2. Copy the **exact redirect URI** shown on the MCP server’s management page into `MCP_OAUTH_REDIRECT_URIS`, then redeploy if you changed the value. ChatGPT selects the stable URI for servers that advertise and return the issuer parameter. The callback-ID variant is also accepted. Choose client metadata authentication when offered, with the public token endpoint method `none`.
3. Sign in to RoomSketch, approve the connection, then use the connector in a test conversation to call `get_capabilities` and preview a change. [Connect and test a custom MCP server](https://developers.openai.com/plugins/deploy/connect-chatgpt) · [ChatGPT OAuth requirements](https://developers.openai.com/plugins/build/auth)

## Codex CLI and IDE

For browser sign-in, add the server and complete the loopback login.

```bash
codex mcp add roomsketch --url https://roomsketch.vercel.app/api/mcp
codex mcp login roomsketch
codex mcp list
```

The CLI normally selects an available loopback port. You can set `mcp_oauth_callback_port = 5555` at the top level of `~/.codex/config.toml` to fix the listener port. In the IDE extension, add a Streamable HTTP MCP server and select **Authenticate** for OAuth. [Codex MCP setup](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

### Design from the CLI

Install Codex CLI if needed and verify `codex --version` in a new terminal. Follow the [official installation guide](https://learn.chatgpt.com/docs/codex/cli). Keep the login command running while approving access in the browser. Confirm the RoomSketch account on the approval page and wait for the terminal to report success. If the loopback callback refuses the connection, start a fresh login on the computer running the browser and approve in its new tab.

After connecting, start a fresh interactive session from your terminal.

```sh
codex
```

Paste the following into the assistant conversation.

```text
Use the RoomSketch MCP server. Read its capabilities and list my projects. Report whether you can create and edit projects and whether I have a free project slot. Keep this check read-only.
```

Then describe the project you want to create.

```text
Use the connected RoomSketch MCP server to create a new editable project named Warm Vintage Living Room. Design a 6 by 5 metre living room with antique-style wooden furniture, a sofa, a coffee table, a rug, and warm yellow lighting. Read capabilities and design guidance, search the catalog, and use an archetype if suitable. If my project allowance is full, let me choose an existing project before editing it. Report unsupported items or approximations. Show a preview, available images, layout checks, and a requirement checklist. Ask me to approve before applying the proposal.
```

Review the proposal, then send this follow-up in the same conversation.

```text
Apply the RoomSketch proposal I just approved using its preview token and revision. If the saved project has changed, read the latest revision and show an updated preview for approval. Verify the saved result and give me the project name and private RoomSketch editor link.
```

Open the editor link or find the project in the dashboard with the same account. A preview becomes a saved design after a successful apply. If the project is missing, ask the assistant to confirm its saved revision and that it created the project through RoomSketch tools. For further changes, provide the project link, save browser edits, and ask the assistant to read the latest revision before previewing an edit.

Claude Code users can run `claude` after authenticating through `/mcp`, then use the same conversation prompts. The public [RoomSketch guide](https://roomsketch.vercel.app/docs/mcp#cli) also includes a refinement prompt and CLI troubleshooting.

For a manual token, create one under RoomSketch **Connections**, store it in `ROOMSKETCH_MCP_TOKEN` in your local environment, and set the following in `~/.codex/config.toml`.

```toml
[mcp_servers.roomsketch]
url = "https://roomsketch.vercel.app/api/mcp"
bearer_token_env_var = "ROOMSKETCH_MCP_TOKEN"
```

## Verify the deployment

Discovery probes use no account credentials. Replace the placeholder URL before running them.

```bash
origin=https://roomsketch.vercel.app
curl -i -X POST "$origin/api/mcp" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
curl -sS "$origin/.well-known/oauth-protected-resource"
curl -sS "$origin/.well-known/oauth-authorization-server"
```

Expected discovery output includes `401 Unauthorized`, `WWW-Authenticate: Bearer` with `resource_metadata`, `resource` equal to the full MCP endpoint, and the same `issuer` origin in the authorization server metadata.

On a test deployment, the following registration probe creates one persistent OAuth client record. Expect HTTP 201 and JSON containing `client_id`, the registered redirect, `token_endpoint_auth_method: "none"`, and both supported grants.

```bash
curl -i "$origin/api/oauth/register" -H 'Content-Type: application/json' \
  --data '{"client_name":"Connector test","redirect_uris":["https://claude.ai/api/mcp/auth_callback"],"token_endpoint_auth_method":"none"}'
```

Run the compatibility script with a dedicated test project that can accept a previewed extra floor. Project tools are read-only throughout this check. Set `ROOMSKETCH_MCP_TOKEN` for the manual bearer checks and optionally set `ROOMSKETCH_MCP_OAUTH_ACCESS_TOKEN` in the local environment for OAuth bearer checks. `--register-fixtures` additionally creates three callback registrations and is intended for test deployments.

```bash
node scripts/compat-check.mjs --url "$origin/api/mcp" \
  --project-id <test-project-uuid> --report docs/COMPATIBILITY.md
```

For MCP Inspector, run `npx @modelcontextprotocol/inspector@latest`, select **Streamable HTTP**, and enter the MCP URL. Authenticate, list tools, call `get_capabilities`, and preview against the same test project. The endpoint intentionally responds `405 Allow: POST` to a standalone GET. Record any client that fails to connect after that response and include the client version when reporting it.
