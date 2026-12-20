'use client';

import { SkeletonHandoff } from '@/components/ui/SkeletonHandoff'
import { useCallback, useEffect, useState } from 'react';
import { CopyBlock } from './connection-guide';
import { KeyRound, Plus, RefreshCw, ShieldCheck } from 'lucide-react';

type Token = { id: string; name: string; scopes: string[]; project_ids: string[] | null; created_at: string; last_used_at: string | null; expires_at: string; revoked_at: string | null; authentication?: 'browser' | 'token' };
function status(token: Token) { return token.revoked_at ? 'Revoked' : new Date(token.expires_at).getTime() <= Date.now() ? 'Expired' : 'Active'; }
function date(value: string | null) { return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never used'; }

export function TokenManager() {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [name, setName] = useState('My assistant');
  const [access, setAccess] = useState('read');
  const [projects, setProjects] = useState('');
  const [days, setDays] = useState(30);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState('active');
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/mcp/tokens', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setTokens(body.tokens); setLoaded(true);
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to load connections.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (secret) document.getElementById('new-access-token')?.scrollIntoView({ block: 'center' });
  }, [secret]);

  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSecret('');
    try {
      const response = await fetch('/api/mcp/tokens', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, scopes: access === 'write' ? ['projects:read', 'projects:write'] : ['projects:read'],
          project_ids: projects.trim() ? projects.split(',').map(id => id.trim()) : null, expires_in_days: days }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error);
      setSecret(body.token); setFilter('active'); setNotice('Token created. Copy it now to configure your client.'); await load();
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to create token.'); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/mcp/tokens', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error);
      setSecret(''); setPendingRevoke(null); setNotice('Token revoked. Clients using it can no longer connect.'); await load();
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to revoke token.'); }
    finally { setBusy(false); }
  }
  const activeCount = tokens.filter(token => status(token) === 'Active').length;
  const visible = tokens.filter(token => filter === 'all' || status(token) === 'Active');
  return <>
    {error && <div role="alert" className="mcp-error">{error}<button type="button" className="mcp-button" disabled={loading} onClick={() => { setError(''); void load(); }}>Retry loading tokens</button></div>}
    <p role="status" className="mcp-small">{notice}</p>
    {secret && <section id="new-access-token" className="mcp-secret" aria-label="Your new access token"><div className="mcp-section-heading"><ShieldCheck size={21} /><h2>Copy your new token</h2></div>
      <p>This value is shown once. Save it in your client before hiding it or leaving this page.</p><CopyBlock label="New access token" value={secret} />
      <button type="button" className="mcp-button" onClick={() => setSecret('')}>I saved it · Hide token</button>
    </section>}
    <section aria-labelledby="tokens-heading" className="mcp-token-section">
      <div className="mcp-token-heading"><div><h2 id="tokens-heading">Your connections</h2><p className="mcp-small">{loaded ? `${activeCount} active of 20 allowed` : 'Your assistant connections'}</p></div>
        <a href="#create-token" className="mcp-button mcp-button-dark"><Plus size={16} /> New token</a></div>
      <div className="mcp-token-toolbar"><label>Show<select value={filter} onChange={e => setFilter(e.target.value)}><option value="active">Active tokens</option><option value="all">All tokens</option></select></label>
        <button className="mcp-button" type="button" disabled={loading || busy} aria-busy={loading} onClick={() => { setError(''); void load(); }}><RefreshCw size={14} /> {loading ? 'Refreshing…' : 'Refresh'}</button></div>
      <SkeletonHandoff loading={loading && !loaded} label="Loading your connections" className="space-y-3"><div className="ra-skeleton h-20" /><div className="ra-skeleton h-20" /></SkeletonHandoff>
      {loading && !loaded ? null : loaded && visible.length === 0 ? <div className="mcp-token-empty"><KeyRound size={24} /><h3>{filter === 'active' ? 'No active connections yet' : 'No connections yet'}</h3><p>Complete browser sign-in, then refresh to see your connection.</p></div> : <ul className="mcp-token-list">{visible.map(token => <li key={token.id}>
        <div className="mcp-token-heading"><strong>{token.name}</strong><span className={`mcp-token-status is-${status(token).toLowerCase()}`}>{status(token)}</span></div>
        <dl className="mcp-token-details"><div><dt>Sign-in method</dt><dd>{token.authentication === 'browser' ? 'Browser' : 'Access token'}</dd></div><div><dt>Permission</dt><dd>{token.scopes.includes('projects:write') ? 'Read and edit' : 'Read only'}</dd></div><div><dt>Project access</dt><dd>{token.project_ids ? `${token.project_ids.length} selected projects` : 'All your projects'}</dd></div>
          <div><dt>Created</dt><dd>{date(token.created_at)}</dd></div><div><dt>Expires</dt><dd>{date(token.expires_at)}</dd></div><div><dt>Last used</dt><dd>{date(token.last_used_at)}</dd></div></dl>
        {token.project_ids && <details><summary>Selected project IDs</summary><p className="mcp-token-id">{token.project_ids.join(', ')}</p></details>}
        {status(token) === 'Active' && (pendingRevoke === token.id ? <div className="mcp-revoke-confirm"><p>Revoke “{token.name}”? The assistant will lose access immediately.</p><button type="button" className="mcp-button mcp-danger" disabled={busy} onClick={() => void revoke(token.id)}>Confirm revoke</button><button type="button" className="mcp-button" disabled={busy} onClick={() => setPendingRevoke(null)}>Cancel</button></div> : <button type="button" disabled={busy} className="mcp-button mcp-danger" onClick={() => setPendingRevoke(token.id)}>Revoke access</button>)}
      </li>)}</ul>}
    </section>
    <section id="create-token" className="mcp-token-section"><h2>Create an access token</h2><p className="mcp-small">Use a separate token for each assistant or automated workflow so you can revoke access independently. <a href="/docs/mcp#tokens">Read the token setup guide</a>.</p>
      <form onSubmit={create} className="mcp-token-form">
        <label>Connection name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Codex on my laptop" /></label>
        <div className="mcp-form-columns"><label>Permission<select value={access} onChange={e => setAccess(e.target.value)}><option value="read">Read projects</option><option value="write">Read and edit projects</option></select><small>Choose read and edit to build rooms or place furniture.</small></label>
        <label>Expires after<select value={days} onChange={e => setDays(Number(e.target.value))}>{[7,30,60,90].map(day => <option key={day} value={day}>{day} days</option>)}</select></label></div>
        <details><summary>Limit access to specific projects (optional)</summary><label>Project IDs<input value={projects} onChange={e => setProjects(e.target.value)} placeholder="Comma-separated project IDs" /></label><small>Leave empty for all your projects. Restricted tokens cannot create new projects.</small></details>
        <button disabled={busy || loading || (loaded && activeCount >= 20)} aria-busy={busy} className="mcp-button mcp-button-dark">{busy ? 'Working…' : 'Create access token'}</button>
      </form></section>
  </>;
}
