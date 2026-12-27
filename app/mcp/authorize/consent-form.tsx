'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, ArrowUpRight, Clock3, LoaderCircle } from 'lucide-react';

export function ConsentForm({ action, input, native, children }: {
  action: string; input: Record<string, string | undefined>; native: boolean; children: ReactNode;
}) {
  const [phase, setPhase] = useState<'idle' | 'sending' | 'waiting' | 'complete' | 'timeout'>('idle');
  const [error, setError] = useState('');
  const [callback, setCallback] = useState('');
  const [receipt, setReceipt] = useState('');
  const popup = useRef<Window | null>(null);

  useEffect(() => {
    if (!receipt) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 120_000;
    async function check() {
      if (Date.now() >= deadline) { setPhase('timeout'); return; }
      try {
        const response = await fetch(`${action.replace(/\/consent$/, '/completion')}?id=${receipt}`, {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (response.ok && (await response.json()).complete && !controller.signal.aborted) {
          setPhase('complete');
          setCallback('');
          popup.current?.close();
          return;
        }
        if ([401, 404].includes(response.status)) { setPhase('timeout'); return; }
      } catch { /* A transient failure can be retried while the receipt is valid. */ }
      if (!controller.signal.aborted) timer = setTimeout(check, 2000);
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [receipt, action]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!native || button?.value !== 'allow') return;
    event.preventDefault();
    if (phase !== 'idle') return;
    // Open during the user gesture so popup blockers do not interrupt the handoff.
    popup.current = window.open('about:blank', '_blank', 'popup,width=520,height=420');
    if (popup.current) {
      popup.current.opener = null;
      popup.current.document.title = 'Connecting to RoomSketch';
      popup.current.document.body.textContent = 'Connecting your assistant to RoomSketch…';
    }
    setPhase('sending');
    setError('');
    const form = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => form.set(name, String(value)));
    form.set('decision', 'allow');
    form.set('completion', 'true');
    try {
      const response = await fetch(action, {
        method: 'POST', headers: { Accept: 'application/json' }, body: form, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error();
      const result = await response.json();
      if (!result.callback || !result.completionId) throw new Error();
      setCallback(result.callback);
      setReceipt(result.completionId);
      setPhase('waiting');
      if (popup.current && !popup.current.closed) popup.current.location.replace(result.callback);
    } catch {
      popup.current?.close();
      setError('Unable to approve this connection. Please try again.');
      setPhase('idle');
    }
  }

  if (['waiting', 'complete', 'timeout'].includes(phase)) {
    const complete = phase === 'complete';
    const timeout = phase === 'timeout';
    return <div className="mcp-completion" aria-live="polite">
      <div className="mcp-completion-icon">{complete ? <Check size={30} /> : timeout ? <Clock3 size={30} /> : <LoaderCircle size={30} />}</div>
      <p className="mcp-eyebrow">ROOMSKETCH CONNECTION</p>
      <h1>{complete ? 'Authentication complete' : timeout ? 'Connection not confirmed' : 'Finishing your connection'}</h1>
      <p>{complete ? 'Your assistant is connected to RoomSketch. You can close this tab and return to your assistant.'
        : timeout ? 'Return to your assistant to check its connection. If setup did not finish, start a new sign-in there.'
        : 'Complete the handoff in the window that opened. This page will confirm when your assistant is connected.'}</p>
      {!complete && !timeout && callback && <a className="mcp-button" href={callback} target="_blank" rel="noreferrer">
        Continue to assistant <ArrowUpRight size={16} />
      </a>}
      <div className="mcp-actions">
        <Link className="mcp-button mcp-button-dark" href="/mcp">Manage connections</Link>
      </div>
      {!complete && !timeout && <p className="mcp-small">If no window opened, choose Continue to assistant. Keep your assistant running on this device.</p>}
    </div>;
  }

  return <>
    {children}
    {error && <p className="mcp-error" role="alert">{error}</p>}
    <form action={action} method="post" className="mcp-actions" onSubmit={submit}>
      {Object.entries(input).map(([name, value]) => value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
      <button className="mcp-button mcp-button-dark" name="decision" value="allow" disabled={phase === 'sending'}>
        {phase === 'sending' ? 'Connecting…' : 'Allow and connect'}
      </button>
      <button className="mcp-button" name="decision" value="deny" disabled={phase === 'sending'}>Cancel</button>
    </form>
  </>;
}
