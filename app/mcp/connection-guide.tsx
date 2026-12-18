'use client';

import { useState } from 'react';
import { Check, Copy, Monitor, Terminal } from 'lucide-react';
import { PUBLIC_MCP_ENDPOINT } from '@/mcp/public-endpoint';

const codexAdd = `codex mcp add roomsketch --url ${PUBLIC_MCP_ENDPOINT}`;
const claudeAdd = `claude mcp add --transport http --scope user roomsketch ${PUBLIC_MCP_ENDPOINT}`;
const checkPrompt = 'Use RoomSketch to list my projects. Ask me to finish signing in if the connection needs authentication.';

export function CopyBlock({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState('');
  return <div className="mcp-code">
    <div className="mcp-code-bar"><span>{label}</span><button type="button" aria-label={`Copy ${label}`} onClick={async () => {
      try { await navigator.clipboard.writeText(value); setMessage('Copied'); }
      catch { setMessage('Select the text and copy it manually.'); }
    }}>{message === 'Copied' ? <Check size={14} /> : <Copy size={14} />}{message === 'Copied' ? 'Copied' : 'Copy'}</button></div>
    <pre tabIndex={0}><code>{value}</code></pre>
    <span className="mcp-visually-hidden" role="status">{message}</span>
    {message.startsWith('Select') && <p className="mcp-copy-error">{message}</p>}
  </div>;
}

export function ConnectionGuide() {
  return <div className="mcp-connection-options">
    <article>
      <Monitor size={21} aria-hidden="true" />
      <h3>Codex desktop</h3>
      <p>In <strong>Settings → MCP servers</strong>, add a Streamable HTTP server named <code>roomsketch</code>. Paste the URL, save, restart, and choose <strong>Authenticate</strong>.</p>
      <CopyBlock label="RoomSketch server URL" value={PUBLIC_MCP_ENDPOINT} />
      <a className="mcp-button" href="codex://settings">Open Codex settings</a>
    </article>
    <article>
      <Monitor size={21} aria-hidden="true" />
      <h3>Claude Connectors</h3>
      <ClaudeConnectorSetup />
    </article>
    <article>
      <Terminal size={21} aria-hidden="true" />
      <h3>Claude Code</h3>
      <ClaudeCodeSetup />
    </article>
  </div>;
}

export function ClaudeConnectorSetup() {
  const [copyFailed, setCopyFailed] = useState(false);
  return <>
    <p>Open Claude’s Connectors page with the RoomSketch URL ready to paste.</p>
    <a className="mcp-button" href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer"
      onClick={async () => {
        try { await navigator.clipboard.writeText(PUBLIC_MCP_ENDPOINT); setCopyFailed(false); }
        catch { setCopyFailed(true); }
      }}>Copy URL and open Claude Connectors</a>
    {copyFailed && <p role="status">Your browser blocked clipboard access. Copy the server URL below.</p>}
    <CopyBlock label="RoomSketch server URL" value={PUBLIC_MCP_ENDPOINT} />
    <ol className="mcp-setup-steps">
      <li>Choose <strong>Add custom connector</strong> or <strong>Add → Custom → Web</strong>.</li>
      <li>Paste the server URL and name the connector <strong>RoomSketch</strong>.</li>
      <li>Choose OAuth and sign in now. Use Claude’s published identity or automatic registration when offered.</li>
      <li>Add the connector, sign in to RoomSketch, and approve access. Enable RoomSketch in your conversation.</li>
    </ol>
    <p className="mcp-small">If your workspace manages connectors, ask an owner to add RoomSketch. <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">Claude custom connector guide</a></p>
  </>;
}

export function ClaudeCodeSetup() {
  return <>
    <p>Copy this block into your local terminal. It registers RoomSketch and starts browser sign-in.</p>
    <CopyBlock label="Add RoomSketch and sign in" value={`${claudeAdd}\nclaude mcp login roomsketch`} />
    <p>Approve access in the browser. Then start a fresh Claude Code session and run <code>/mcp</code> to see RoomSketch. This terminal setup appears in Claude Code’s <code>/mcp</code> menu.</p>
    <details>
      <summary>Already added RoomSketch or need to sign in?</summary>
      <CopyBlock label="Sign in to RoomSketch" value="claude mcp login roomsketch" />
      <p>If your Claude Code version lacks the login command, start a fresh session, run <code>/mcp</code>, and select <strong>RoomSketch → Authenticate</strong>.</p>
    </details>
    <p className="mcp-small"><a href="https://code.claude.com/docs/en/mcp">Claude Code MCP guide</a></p>
  </>;
}

export function CliConnectionGuide() {
  return <>
    <CopyBlock label="Paste into your terminal" value={codexAdd} />
    <p>Codex opens the browser when it discovers OAuth. If no window opens, run <code>codex mcp login roomsketch</code>.</p>
    <details><summary>Already added RoomSketch?</summary>
      <CopyBlock label="Sign in again" value="codex mcp login roomsketch" />
    </details>
    <details><summary>Copy a setup prompt for Codex</summary>
      <p>Use a local Codex session with terminal access and complete browser approval yourself.</p>
      <CopyBlock label="Codex setup prompt" value={`Check whether this local Codex installation already has a server named roomsketch. If it does, show me its configuration before changing it. Otherwise run: ${codexAdd}. If browser sign-in does not start, ask me to run codex mcp login roomsketch. Keep tokens out of chat and verify the connection by listing my projects.`} />
    </details>
    <CopyBlock label="Check the connection in a new chat" value={checkPrompt} />
  </>;
}

export function ManualTokenGuide() {
  const [shell, setShell] = useState('powershell');
  const env = shell === 'powershell'
    ? "$env:ROOMSKETCH_MCP_TOKEN = 'paste-your-token-here'"
    : "export ROOMSKETCH_MCP_TOKEN='paste-your-token-here'";
  const claudeConfig = JSON.stringify({
    mcpServers: { roomsketch: { type: 'http', url: PUBLIC_MCP_ENDPOINT,
      headers: { Authorization: 'Bearer ${ROOMSKETCH_MCP_TOKEN}' } } },
  }, null, 2);
  return <>
    <p>Create an access token from <a href="/mcp#create-token">Connections</a>. Choose read and edit access to design, or restrict the token to selected projects.</p>
    <label className="mcp-client-picker">Shell
      <select value={shell} onChange={event => setShell(event.target.value)}>
        <option value="powershell">Windows PowerShell</option><option value="bash">Bash or Zsh</option>
      </select>
    </label>
    <CopyBlock label="Set the token locally in your terminal" value={env} />
    <h3>Codex</h3>
    <CopyBlock label="Add RoomSketch with token authentication" value={`${codexAdd} --bearer-token-env-var ROOMSKETCH_MCP_TOKEN`} />
    <h3>Claude Code</h3>
    <CopyBlock label="RoomSketch entry for .mcp.json" value={claudeConfig} />
    <p className="mcp-small">Merge the entry into your project’s <code>.mcp.json</code> if it already has servers. Launch your client from the terminal where you set the token. Keep the token out of chat and source control.</p>
  </>;
}
