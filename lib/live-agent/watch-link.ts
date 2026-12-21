import type { AgentRun } from './types';

export function watchPath(run: Pick<AgentRun,'id'|'project_id'>) {
  return '/projects/'+encodeURIComponent(run.project_id ?? run.id);
}

export function incomingBuild(runs:AgentRun[], known:Set<string>, projectId?:string) {
  return runs.find(run => !known.has(run.id) && (!projectId || (run.project_id ?? run.id)===projectId)
    && !['saved','inactive','conflict'].includes(run.phase));
}

// An uncommitted workspace uses the server-issued run UUID until its first save.
export function projectBuild(runs:AgentRun[], projectId:string, base:string|null, now:number) {
  const run = runs.find(item => (item.project_id ?? item.id) === projectId);
  if (!run || run.phase==='inactive' || run.phase==='conflict' || Date.parse(run.expires_at)<=now) return;
  if (run.phase==='saved') {
    if (!run.committed_revision || run.committed_revision===base) return;
    if (run.base_revision!==base) return;
  } else if (run.project_id && (run.base_revision!==base || now-Date.parse(run.updated_at)>30*60_000)) return;
  return run;
}
