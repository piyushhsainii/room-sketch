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
      <Terminal size={21} aria-hidden="true" />
      <h3>Claude Code</h3>
      <p>Add the server from your terminal, then choose RoomSketch in Claude Code’s <code>/mcp</code> menu and select <strong>Authenticate</strong>.</p>
      <CopyBlock label="Add RoomSketch to Claude Code" value={claudeAdd} />
      <a className="mcp-button" href="/docs/mcp#cli">Install and sign in from a terminal</a>
    </article>
  </div>;
}

export function CliConnectionGuide() {
  const [client, setClient] = useState<'codex' | 'claude'>('codex');
  const isCodex = client === 'codex';
  const add = isCodex ? codexAdd : claudeAdd;
  const login = `${client} mcp login roomsketch`;
  const assistantPrompt = [
    `Connect the RoomSketch MCP server to this local ${isCodex ? 'Codex' : 'Claude Code'} installation.`,
    'Check for an existing server named roomsketch first. If it exists, tell me how it is configured before changing anything.',
    `Otherwise run this command locally: ${add}`,
    isCodex ? `If browser sign-in does not start, tell me to run ${login}.` : `Then tell me to run ${login} in my terminal.`,
    'Let me finish authorizing in my browser. Tell me if a restart is needed. Do not ask for a token or edit my projects.',
  ].join('\n');
  return <>
    <label className="mcp-client-picker">Assistant
      <select value={client} onChange={event => setClient(event.target.value as typeof client)}>
        <option value="codex">Codex</option><option value="claude">Claude Code</option>
      </select>
    </label>
    <CopyBlock label={isCodex ? 'Paste into your terminal' : 'Paste into Bash, Zsh, or PowerShell 7+'}
      value={isCodex ? add : `${add} && ${login}`} />
    <p>{isCodex
      ? <>Codex opens the browser when it discovers OAuth. If no window opens, run <code>{login}</code>.</>
      : <>Sign in from the browser window Claude Code opens.</>}</p>
    {!isCodex && <details><summary>Commands for Windows PowerShell 5.1</summary>
      <CopyBlock label="Add RoomSketch" value={add} /><CopyBlock label="Open browser sign-in" value={login} />
    </details>}
    <details><summary>Already added RoomSketch?</summary>
      <p>Use this command to sign in again. If the server still uses a manual bearer token and you want to switch to browser sign-in, remove that configuration from your client before adding RoomSketch again.</p>
      <CopyBlock label="Sign in again" value={login} />
    </details>
    <details><summary>Paste instructions into your assistant instead</summary>
      <p>Use a local session with terminal access. The assistant may ask you to approve a command or run browser sign-in in your own terminal.</p>
      <CopyBlock label="Assistant setup prompt" value={assistantPrompt} />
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
