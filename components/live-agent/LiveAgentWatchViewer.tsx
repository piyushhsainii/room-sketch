'use client';

import dynamic from 'next/dynamic';
import {WorkspaceViewTabs,type WorkspaceView} from '@/components/workspace/WorkspaceViewTabs';
import {CompactInspectionModes} from '@/components/workspace/CompactInspectionModes';
import Link from 'next/link';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Scene3DHandle } from '@/components/workspace/3DScene';
import { PrintableFloorPlan2D, computeBoundsM } from '@/components/workspace/export/PrintableFloorPlan2D';
import type { RevisionEntityChange } from '@/lib/workspace/revision-types';
import { CheckpointFollower, fetchCheckpoint } from '@/lib/live-agent/checkpoint-client';
import { checkpointFloor, type CheckpointRead, type LiveCheckpoint } from '@/lib/live-agent/checkpoint-types';

const EditorPreview = dynamic(() => import('@/components/workspace/EditorPreview'), { ssr: false });
type Props = {
  runId: string;
  runPhase?: import('@/lib/live-agent/types').RunPhase;
  projectId?: string | null;
  initialCheckpoint?: LiveCheckpoint | null;
  checkpointVersion?: number;
  activityRail?: ReactNode;
  /** Fixture/test adapter; live callers use the authenticated endpoint. */
  readCheckpoint?: (after: number, signal: AbortSignal) => Promise<CheckpointRead>;
};

export function LiveAgentWatchViewer({ runId, projectId, initialCheckpoint = null,
  checkpointVersion = 0, activityRail, readCheckpoint, runPhase }: Props) {
  // A run change is a distinct viewer session. Geometry versions never key this component/canvas.
  return <WatchSession key={runId} {...{ runId, projectId, initialCheckpoint, checkpointVersion, activityRail, readCheckpoint, runPhase }} />;
}

function WatchSession({ runId, projectId, initialCheckpoint = null, checkpointVersion = 0, activityRail, readCheckpoint, runPhase }: Props) {
  const [checkpoint, setCheckpoint] = useState(initialCheckpoint);
  const [following, setFollowing] = useState(true);
  const [selectedFloor, setSelectedFloor] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceView>('3d');
  const [inspection, setInspection] = useState<'solid' | 'cutaway' | 'xray'>('solid');
  const [unavailable3d, setUnavailable3d] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [expiredHighlightVersion, setExpiredHighlightVersion] = useState(0);
  const [error, setError] = useState('');
  const scene = useRef<Scene3DHandle>(null);
  const root = useRef(null);
  const canvasHost = useRef<HTMLElement>(null);
  const follower = useRef<CheckpointFollower | null>(null);
  const floor = checkpoint ? checkpointFloor(checkpoint, selectedFloor, following) : undefined;
  const plan = checkpoint?.document.projectFloorPlan;
  const highlighted = useMemo(() => checkpoint && checkpoint.version > expiredHighlightVersion
    ? checkpoint.affectedEntityIds : [], [checkpoint, expiredHighlightVersion]);

  useEffect(() => {
    const sync = new CheckpointFollower({ initial: initialCheckpoint,
      read: readCheckpoint ?? ((after, signal) => fetchCheckpoint(runId, after, signal)),
      apply: next => { setCheckpoint(next); setError(''); },
      healthy: () => setError(''),
      error: problem => setError(problem instanceof Error ? problem.message : 'Draft refresh paused. Retrying.'),
    });
    follower.current = sync;
    const visibility = () => { sync.setHidden(document.hidden); setHidden(document.hidden); };
    const focus = () => sync.refresh();
    visibility();
    if (!document.hidden) sync.refresh();
    // Phase 1 owns the one private subscription; version props trigger immediate reads.
    // Bounded polling also covers disconnected/reconnect notification delivery.
    const timer = window.setInterval(() => sync.refresh(), 5000);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus);
    window.addEventListener('online', focus);
    return () => {
      sync.stop(); follower.current = null; window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', focus); window.removeEventListener('online', focus);
    };
  }, [runId, readCheckpoint, initialCheckpoint]);

  useEffect(() => {
    const host = canvasHost.current;
    const lost = () => { setUnavailable3d(true); setMode('2d'); };
    host?.addEventListener('webglcontextlost', lost, true);
    return () => host?.removeEventListener('webglcontextlost', lost, true);
  }, []);

  useEffect(() => { follower.current?.refresh(checkpointVersion); }, [checkpointVersion]);
  useEffect(() => {
    if (!checkpoint) return;
    const timer = window.setTimeout(() => setExpiredHighlightVersion(checkpoint.version), 1800);
    return () => window.clearTimeout(timer);
  }, [checkpoint]);

  const highlights = useMemo<RevisionEntityChange[]>(() => plan?.floors.flatMap(item => highlighted.map(id => ({
    floor_id: item.id, id, kind: 'entity', action: 'modified' as const,
  }))) ?? [], [plan, highlighted]);
  function pause() {
    if (floor) setSelectedFloor(floor.id);
    setFollowing(false);
  }
  function resume() { setFollowing(true); follower.current?.refresh(); }

  const twoD = floor ? <DraftPlan2D floor={floor} highlights={highlighted} onInteraction={pause} /> : null;

  return <main className="fixed inset-0 flex flex-col bg-[#eeefeb] text-[#252822]">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 bg-white px-5 py-3">
      <div><div className="text-sm font-semibold">RoomSketch <span className="font-normal text-neutral-500">/ Watch build</span></div>
        <p className="text-xs text-neutral-500">Build draft · Read only{checkpoint ? ` · Checkpoint ${checkpoint.version}` : ''}</p></div>
      <div className="flex items-center gap-3 text-sm">
        <button type="button" className="rounded-full bg-[#e2e9d8] px-4 py-2" onClick={following ? pause : resume}>
          {following ? (['saved','inactive','needs_attention','conflict'].includes(runPhase ?? '') ? 'Inspecting draft' : 'Following build') : 'Resume following'}</button>
        <Link href={projectId ? `/projects/${encodeURIComponent(projectId)}` : '/dashboard'} className="underline underline-offset-4">
          {projectId ? 'Back to editing' : 'Back to projects'}</Link>
      </div>
    </header>
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside aria-label="RoomSketch activity" className="max-h-48 w-full shrink-0 overflow-auto border-b border-black/10 bg-white p-5 md:max-h-none md:w-72 md:border-r">
        {activityRail ?? <><h1 className="font-semibold">RoomSketch activity</h1><p className="mt-3 text-sm text-neutral-500">
          {checkpoint ? 'A completed build batch is ready to inspect.' : 'Preparing the first draft checkpoint…'}</p>
          {checkpoint && <p className="mt-3 text-xs text-neutral-500">Last confirmed checkpoint: {new Date(checkpoint.createdAt).toLocaleTimeString()}</p>}</>}
        <p className="mt-5 text-xs text-neutral-500">{following ? 'Following the latest confirmed draft floor.' : 'View paused. New confirmed geometry will still appear.'}</p>
        {error && <p role="status" className="mt-3 text-sm text-amber-800">{error}</p>}
      </aside>
      <section ref={canvasHost} aria-label="Draft canvas" className="relative flex min-h-0 flex-1 flex-col">
        <nav aria-label="Draft view controls" className="flex flex-wrap items-center gap-2 border-b border-black/10 px-4 py-2 text-sm">
          <WorkspaceViewTabs value={mode} onChange={setMode} unavailable3D={unavailable3d}/>
          {plan && <select aria-label="Floor" value={floor?.id ?? ''} onChange={event => { pause(); setSelectedFloor(event.target.value); }}>
            {plan.floors.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>}
          {mode !== '2d' && <CompactInspectionModes mode={inspection} onMode={value=>{pause();setInspection(value);}}/>}
          <button type="button" onClick={() => { pause(); scene.current?.frameInspection('preset-iso'); }}>Frame view</button>
          <span className="ml-auto text-xs text-neutral-500" role="status">{highlighted.length ? 'Updated geometry highlighted' : 'Read-only draft'}</span>
        </nav>
        {!checkpoint || !floor || !plan ? <div role="status" className="m-auto p-8 text-sm text-neutral-500">{error || (runPhase==='saved' ? 'Build completed without a draft preview. Open the saved project to inspect the committed result.' : ['inactive','needs_attention','conflict'].includes(runPhase ?? '') ? 'No draft preview is available. Review the build activity for details.' : 'Waiting for the first completed build batch…')}</div> :
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-y-0 right-0" style={{width:mode==='split'?'50%':'100%',visibility:mode!=='2d'&&!unavailable3d?'visible':'hidden'}}
              onContextMenu={event => event.preventDefault()}>
              <DraftSceneBoundary onFailure={() => { setUnavailable3d(true); setMode('2d'); }}>
                <EditorPreview sceneRef={scene} exportRootRef={root} floors={plan.floors} activeFloorId={floor.id}
                  activeFp={floor.state} sceneConfig={checkpoint.document.sceneConfig} viewMode="single" showUnderlay={false}
                  inspection={inspection} roof={plan.roof} designed={!!plan.styleProfile} cutoutDrawInProgress={false}
                  suspended={hidden || mode === '2d' || unavailable3d}
                  preserveCamera onCameraInteraction={pause} revisionHighlights={highlights} />
              </DraftSceneBoundary>
            </div>
            <div className="absolute inset-y-0 left-0 border-r border-black/10" style={{width:mode==='split'?'50%':'100%'}} hidden={mode === '3d'} onPointerDown={pause} onWheel={pause}>{twoD}</div>
          </div>}
      </section>
    </div>
  </main>;
}

class DraftSceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function DraftPlan2D({ floor, highlights, onInteraction }: {
  floor: NonNullable<ReturnType<typeof checkpointFloor>>; highlights: string[]; onInteraction: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [bounds, setBounds] = useState(() => computeBoundsM(floor.state));
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  return <div className="relative size-full overflow-hidden touch-none" onWheel={event => {
    onInteraction(); setZoom(value => Math.min(5, Math.max(.25, value * (event.deltaY < 0 ? 1.1 : 1 / 1.1))));
  }} onPointerDown={event => {
    onInteraction(); event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
  }} onPointerMove={event => {
    if (drag.current) setPan({ x: drag.current.px + event.clientX - drag.current.x, y: drag.current.py + event.clientY - drag.current.y });
  }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
    <div className="size-full p-8 [&_svg]:h-full [&_svg]:w-full" style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})` }}>
      <PrintableFloorPlan2D fp={floor.state} scale={100} paperSize="A3" floorLabel={floor.label}
        highlightedEntityIds={highlights} viewportBounds={bounds} />
    </div>
    <div className="absolute bottom-4 right-4 flex gap-3 rounded bg-white p-2 text-sm" onPointerDown={event => event.stopPropagation()}>
      <button type="button" aria-label="Zoom out" onClick={() => { onInteraction(); setZoom(value => Math.max(.25, value / 1.2)); }}>−</button>
      <span>{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={() => { onInteraction(); setZoom(value => Math.min(5, value * 1.2)); }}>+</button>
      <button type="button" onClick={() => { onInteraction(); setZoom(1); setPan({ x: 0, y: 0 }); setBounds(computeBoundsM(floor.state)); }}>Reset 2D view</button>
    </div>
  </div>;
}
