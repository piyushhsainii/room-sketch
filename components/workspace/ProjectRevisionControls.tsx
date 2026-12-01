'use client';

import { useAgentActivity } from '@/lib/live-agent/client';
import { liveAgentClientEnabled } from '@/lib/live-agent/types';
import { useEffect, useRef, useState } from 'react';
import type { EditorDraft, EditorSnapshot } from '@/lib/workspace/editor-drafts';
import { renderPreview } from '@/mcp/preview';
import { compareSnapshots } from '@/lib/workspace/compare-snapshots';
import { migrateToMultiFloor } from './lib/migrateToMultiFloor';
import type { ProjectRevision, RevisionSource, RevisionSummary } from '@/lib/workspace/revision-types';

type Head = { revision: string | null; source?: RevisionSource | null; changes?: RevisionSummary; history_available?: boolean };
type History = { revisions: ProjectRevision[]; next?: number };
type Preview = ProjectRevision & { svg: string; floor: string };

async function readRevision<T>(projectId: string, query: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const params = new URLSearchParams({ project_id: projectId, ...query });
  const response = await fetch(`/api/workspace/project-revisions?${params}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Could not load revision information.');
  return response.json() as Promise<T>;
}

export const editorLiveSync = process.env.NEXT_PUBLIC_EDITOR_LIVE_SYNC !== 'false';

type Props = {
  projectId: string;
  base: string | null;
  dirty: boolean;
  conflict: boolean;
  draft?: EditorDraft;
  onRecover: (draft: EditorDraft) => void;
  onDismissDraft: (draft: EditorDraft) => void;
  onCancelConflict: () => void;
  onCopy: () => Promise<void>;
  onAutoReload: (revision: string) => Promise<boolean>;
  onReload: (changes?: RevisionSummary) => Promise<void>;
  getSnapshot: () => EditorSnapshot | undefined;
  onRestore: (revision: string | null) => Promise<void>;
};

export function ProjectRevisionControls({ projectId, base, dirty, conflict, draft, onRecover, onDismissDraft,
  onCancelConflict, onCopy, onReload, onAutoReload, onRestore, getSnapshot }: Props) {
  const {runs} = useAgentActivity();
  const savedRun = runs.find(run => run.project_id === projectId && run.phase === 'saved');
  const attempted = useRef<string | undefined>(undefined);
  const [head, setHead] = useState<Head>();
  const [dismissed, setDismissed] = useState<string | null>();
  const [panel, setPanel] = useState<'history' | 'differences'>();
  const [history, setHistory] = useState<History>();
  const [preview, setPreview] = useState<Preview>();
  const [comparison, setComparison] = useState<{ local: string; saved: string; summary: RevisionSummary; revision: string | null }>();
  const [agentOnly, setAgentOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const modal = conflict || panel !== undefined;

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const controller = new AbortController();
    async function poll() {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try {
        const latest = await readRevision<Head>(projectId, { base: base ?? 'legacy' }, controller.signal);
        if (active) setHead(latest);
      } catch { /* A later poll can recover from transient network errors. */ }
      finally { inFlight = false; }
    }
    void poll();
    const timer = window.setInterval(poll, 10_000);
    const onVisible = () => { void poll(); };
    window.addEventListener('focus',onVisible);
    window.addEventListener('roomsketch:projects-changed',onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus',onVisible);
      window.removeEventListener('roomsketch:projects-changed',onVisible);
    };
  }, [projectId, base, savedRun?.committed_revision]);

  useEffect(() => {
    const revision=head?.revision;
    if (!liveAgentClientEnabled || !revision || revision===base || savedRun?.committed_revision!==revision ||
        dirty || draft || conflict || panel || busy || attempted.current===revision) return;
    attempted.current=revision;
    void onAutoReload(revision).catch(()=>{});
  },[head?.revision,base,savedRun?.committed_revision,dirty,draft,conflict,panel,busy,onAutoReload]);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (modal && !node.open) node.showModal();
    if (!modal && node.open) node.close();
  }, [modal]);

  function close() {
    setPanel(undefined);
    setPreview(undefined);
    setComparison(undefined);
    setError('');
    onCancelConflict();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not complete that action.'); }
    finally { setBusy(false); }
  }

  function loadLatest() {
    void run(async () => { await onReload(head?.changes); close(); });
  }

  function openHistory(older = false) {
    setPanel('history');
    void run(async () => {
      const cursor = older ? history?.next : undefined;
      const page = await readRevision<History>(projectId, { mode: 'history', ...(cursor && { cursor: String(cursor) }) });
      setHistory({ ...page, revisions: older ? [...(history?.revisions ?? []), ...page.revisions] : page.revisions });
    });
  }

  function review() {
    setPanel('differences');
    void run(async () => {
      const local = getSnapshot();
      const response = await fetch('/api/workspace/floorplan-editor-state?' + new URLSearchParams({ project_id: projectId }), { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load the latest saved design.');
      const { floorplan_editor_state: state } = await response.json();
      if (!local || !state?.sceneConfig) throw new Error('The current design is unavailable for comparison.');
      const saved = { sceneConfig: state.sceneConfig, projectFloorPlan: migrateToMultiFloor(state.projectFloorPlan ?? state.floorPlanState) };
      const localFloor = local.projectFloorPlan.floors.find(floor => floor.id === local.projectFloorPlan.activeFloorId) ?? local.projectFloorPlan.floors[0];
      const savedFloor = saved.projectFloorPlan.floors.find(floor => floor.id === localFloor.id) ?? saved.projectFloorPlan.floors[0];
      setComparison({ local: renderPreview({ ...local, revision: base }, localFloor.id, true),
        saved: renderPreview({ ...saved, revision: state.revision ?? null }, savedFloor.id, true),
        summary: compareSnapshots(local, saved), revision: state.revision ?? null });
    });
  }

  const button = 'rounded-md border border-slate-400 px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
  const showBanner = head && head.revision !== base && head.revision !== dismissed;
  return (
    <>
      {head?.history_available && <button type="button" className={`fixed bottom-5 right-5 z-30 bg-white shadow ${button}`} onClick={() => openHistory()}>Version history</button>}
      {(draft || showBanner) && <aside aria-label="Project updates" className="fixed left-1/2 top-16 z-40 grid w-[min(32rem,calc(100vw-1rem))] -translate-x-1/2 gap-2 text-sm text-slate-950">
        {draft && <div className="rounded-lg border border-slate-300 bg-white p-3 shadow">
          <p role="status">Unsaved edits from {new Date(draft.savedAt).toLocaleString()} are available.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => onRecover(draft)}>Recover unsaved edits</button>
            <button type="button" className={button} onClick={() => onDismissDraft(draft)}>Dismiss</button>
          </div>
        </div>}
        {showBanner && <div className="rounded-lg border border-slate-300 bg-white p-3 shadow">
          <p role="status">{head.source === 'mcp' ? 'An agent updated this project' : 'This project was updated in another session'}{head.revision ? ` (rev ${head.revision.slice(0, 8)})` : ''}. {dirty && 'Loading the saved design keeps your unsaved edits as a recoverable draft.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={review}>{head.source === 'mcp' || savedRun?.committed_revision===head.revision ? 'Review AI changes' : 'Review changes'}</button>
            <button type="button" className={button} onClick={loadLatest}>Load latest</button>
            <button type="button" className={button} onClick={() => setDismissed(head.revision)}>Dismiss</button>
          </div>
        </div>}
      </aside>}
      <dialog ref={dialog} aria-labelledby="project-revisions-title" onCancel={event => { event.preventDefault(); if (!busy) close(); }}
        className="m-auto max-h-[85vh] w-[min(37rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-slate-300 bg-white p-5 text-slate-950 shadow-xl backdrop:bg-black/50">
        <h2 id="project-revisions-title" className="mb-3 text-lg font-semibold">
          {panel === 'history' ? 'Version history' : panel === 'differences' ? 'Saved changes' : 'Save conflict'}
        </h2>
        {conflict && <p className="mb-3">A newer revision was saved. Your edits are still open.</p>}
        {panel === 'differences' && comparison && <section aria-label="Design comparison">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[['Your open design', comparison.local], ['Latest saved design', comparison.saved]].map(([label, svg]) =>
              <figure key={label}><figcaption className="mb-2 text-sm font-medium">{label}</figcaption>
                <img className="h-52 w-full border border-slate-200 object-contain" src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt={label} /></figure>)}
          </div>
          <p className="my-3 text-sm">Differences from your open design to saved revision {comparison.revision?.slice(0, 8) ?? 'legacy'}.</p>
          <Changes summary={comparison.summary} />
        </section>}
        {panel === 'history' && <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={agentOnly} onChange={event => setAgentOnly(event.target.checked)} /> Agent changes only</label>
          <ul className="mt-3 grid gap-2">
            {history?.revisions.filter(row => !agentOnly || row.source === 'mcp').map(row => <li key={row.revision ?? 'legacy'}>
              <button type="button" className={`${button} w-full text-left`} disabled={busy} onClick={() => void run(async () => {
                setPreview(await readRevision<Preview>(projectId, { mode: 'preview', revision: row.revision ?? 'legacy' }));
              })}>
                {row.source === 'mcp' ? 'Agent' : 'Editor'} · {new Date(row.created_at).toLocaleString()} · {row.revision?.slice(0, 8) ?? 'Legacy'}
                <span className="block font-normal">{row.summary.counts.added} added, {row.summary.counts.modified} modified, {row.summary.counts.removed} removed</span>
              </button>
            </li>)}
          </ul>
          {history?.next && <button type="button" className={`${button} mt-2`} disabled={busy} onClick={() => openHistory(true)}>Older revisions</button>}
          {preview && <section aria-label="Selected revision" className="mt-4 border-t border-slate-300 pt-3">
            <img className="mb-3 max-h-60 w-full object-contain" src={`data:image/svg+xml,${encodeURIComponent(preview.svg)}`} alt={`Saved plan preview for ${preview.floor}`} />
            <Changes summary={preview.summary} />
            <button type="button" className={`${button} mt-3`} disabled={busy} onClick={() => {
              const message = dirty ? 'Restore this revision and discard your unsaved edits?' : 'Restore this snapshot as a new revision?';
              if (window.confirm(message)) void run(async () => { await onRestore(preview.revision); close(); });
            }}>Restore as new revision</button>
          </section>}
        </>}
        {busy && <p role="status" className="mt-2">Working…</p>}
        {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {conflict && <button type="button" className={button} disabled={busy} onClick={() => void run(onCopy)}>Save as copy</button>}
          {(conflict || panel === 'differences') && <button type="button" className={button} disabled={busy} onClick={loadLatest}>Load latest</button>}
          {conflict && panel !== 'differences' && <button type="button" className={button} disabled={busy} onClick={review}>Review differences</button>}
          <button type="button" className={button} disabled={busy} onClick={close}>{conflict ? 'Cancel' : 'Close'}</button>
        </div>
      </dialog>
    </>
  );
}

function Changes({ summary }: { summary: RevisionSummary }) {
  return <>
    <p>{summary.counts.added} added, {summary.counts.modified} modified, {summary.counts.removed} removed.</p>
    <ul className="mt-2 max-h-40 overflow-auto break-all text-sm">
      {summary.entities.map((change, index) => <li key={`${change.floor_id}/${change.id}/${index}`}>{change.action} {change.kind}{change.id && ` · ${change.id}`}</li>)}
    </ul>
    {summary.more && <p className="text-sm">Some changes are outside the available detail.</p>}
  </>;
}
