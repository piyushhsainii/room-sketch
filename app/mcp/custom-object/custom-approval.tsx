'use client';

import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';

type Preview = { name: string; intent: string; project: string; dimensions: { w: number; d: number; h: number };
  triangle_count: number; preview_svg: string; status: 'awaiting_confirmation' | 'approved'; replaces?: { name: string; version: number } };

export function CustomApproval() {
  const [review, setReview] = useState<{ preview: Preview; proposalId: string } | null>(null);
  const [message, setMessage] = useState('Loading proposal…');
  const [signedOut, setSignedOut] = useState(false);
  const [pending, setPending] = useState(false);

  const request = useCallback(async (decision: 'review' | 'approve', signal?: AbortSignal, reviewedId?: string) => {
    const proposal_id = reviewedId ?? new URLSearchParams(window.location.hash.slice(1)).get('proposal');
    if (!proposal_id) { setMessage('Open a proposal link from your RoomSketch assistant.'); return; }
    setPending(true);
    setSignedOut(false);
    setMessage(decision === 'approve' ? 'Saving your approval…' : 'Loading proposal…');
    try {
      const response = await fetch('/api/mcp/custom-object-approval', { method: 'POST', signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proposal_id, decision }) });
      const answer = await response.json();
      if (!response.ok) {
        setSignedOut(response.status === 401);
        setMessage(answer.error || 'The proposal could not be loaded.');
        return;
      }
      setReview({ preview: answer, proposalId: proposal_id });
      setMessage(answer.status === 'approved' ? 'Approved. Return to your assistant to finish creating the object.' : '');
    } catch {
      if (!signal?.aborted) setMessage('The proposal could not be loaded.');
    } finally { if (!signal?.aborted) setPending(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void request('review', controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [request]);

  const preview = review?.preview;
  return <>
    {review && preview && <>
      <p><strong>{preview.name}</strong> for {preview.project}</p>
      {preview.replaces && <p>New version of {preview.replaces.name}, version {preview.replaces.version}.</p>}
      <p>{preview.intent}</p>
      <Image unoptimized width={300} height={150} src={`data:image/svg+xml,${encodeURIComponent(preview.preview_svg)}`}
        alt={`Schematic plan and front preview of ${preview.name}`} />
      <p className="mcp-small">{preview.dimensions.w} m wide, {preview.dimensions.d} m deep, {preview.dimensions.h} m high. {preview.triangle_count} triangles.</p>
      {preview.status === 'awaiting_confirmation' && <div className="mcp-actions">
        <button type="button" className="mcp-button mcp-button-dark" disabled={pending} onClick={() => void request('approve', undefined, review.proposalId)}>Approve custom object</button>
        <button type="button" className="mcp-button" disabled={pending} onClick={() => { setReview(null); setMessage('Proposal declined.'); }}>Decline</button>
      </div>}
    </>}
    {message && <p role="status">{message}</p>}
    {signedOut && <div className="mcp-actions">
      <a className="mcp-button" href="/login" target="_blank" rel="noopener noreferrer">Sign in to RoomSketch</a>
      <button type="button" className="mcp-button" onClick={() => void request('review')}>Continue after signing in</button>
    </div>}
  </>;
}
