jest.mock('@/mcp/auth',()=>({...jest.requireActual('@/mcp/auth'),adminClient:jest.fn()}));
import {adminClient} from '@/mcp/auth';
import {beginBuildRun,registerCompletedBatchHook} from '@/lib/live-agent/server';
import {emptyDocument} from '@/mcp/document';
const principal={userId:'owner',tokenId:'token',projectIds:null,scopes:['projects:read','projects:write']};
function storage(){
 const query:Record<string,jest.Mock>={};
 for(const method of ['select','eq','upsert','update','abortSignal']) query[method]=jest.fn(()=>query);
 query.single=jest.fn(async()=>({data:{id:'run'},error:null}));
 query.maybeSingle=jest.fn(async()=>({data:{id:'project'},error:null}));
 query.then=jest.fn((resolve)=>Promise.resolve({error:null}).then(resolve));
 const rpc=jest.fn(()=>query);
 jest.mocked(adminClient).mockReturnValue({from:jest.fn(()=>query),rpc} as never);
 return {query,rpc};
}
beforeEach(()=>{process.env.LIVE_AGENT_SYNC='true';});
afterEach(()=>{delete process.env.LIVE_AGENT_SYNC;jest.clearAllMocks();});
test('server-issued context binds receipt hash, isolates checkpoint failure and only publishes whitelisted fields',async()=>{
 const {query,rpc}=storage();
 const hook=jest.fn(async(batch)=>{batch.document.revision='writer-mutated-copy';throw new Error('fixture writer unavailable');});
 const unregister=registerCompletedBatchHook(hook);
 try{
  const run=await beginBuildRun(principal,{requestId:'request',identityHash:'identity'});
  expect(run?.id).toBe('run');
  const document=emptyDocument();
  await run?.completedBatch({document,batchIndex:0});
  expect(document.revision).toBeNull();
  expect(hook).toHaveBeenCalledWith(expect.objectContaining({runId:'run',ownerId:'owner',batchIndex:0}));
  await run?.bindSave('signed-save');expect(query.update).toHaveBeenCalledWith({save_hash:'signed-save'});
  await run?.emit('saved',{key:'saved:revision',revision:'revision',projectId:'project'});
  expect(rpc).toHaveBeenLastCalledWith('agent_run_event',{p_run:'run',p_owner:'owner',p_phase:'saved',p_key:'saved:revision',p_checkpoint:null,p_revision:'revision',p_project:'project'});
 }finally{unregister();}
});
test('a stalled optional checkpoint cannot hang the build and explicit composition hook is supported',async()=>{
 jest.useFakeTimers();storage();
 const hook=jest.fn(()=>new Promise<void>(()=>{}));
 const run=await beginBuildRun(principal,{requestId:'request',identityHash:'identity'},{completedBatch:hook});
 const completion=run!.completedBatch({document:emptyDocument(),batchIndex:0});
 await jest.advanceTimersByTimeAsync(2000);await completion;
 expect(hook).toHaveBeenCalledTimes(1);jest.useRealTimers();
});
test('restricted credentials never create account-wide runs',async()=>{
 storage();expect(await beginBuildRun({...principal,projectIds:['project']},{requestId:'request',identityHash:'identity'})).toBeUndefined();
 expect(adminClient).not.toHaveBeenCalled();
});

test('returned storage errors are diagnosed without exposing database messages or failing the build',async()=>{
 const warn=jest.spyOn(console,'warn').mockImplementation(()=>{});
 try {
  const {query}=storage();
  query.then.mockImplementation(resolve=>Promise.resolve({error:{code:'42P01',message:'secret=private project payload'}}).then(resolve));
  expect(await beginBuildRun(principal,{requestId:'request',identityHash:'identity'})).toBeUndefined();
  expect(JSON.parse(warn.mock.calls[0][0])).toEqual({event:'live_agent_delivery_failed',stage:'run_insert',code:'42P01'});
  query.then.mockImplementation(resolve=>Promise.resolve({error:null}).then(resolve));
  const run=await beginBuildRun(principal,{requestId:'request',identityHash:'identity'});
  query.then.mockImplementation(resolve=>Promise.resolve({error:{code:'PGRST202',message:'secret=private'}}).then(resolve));
  await expect(run!.emit('building')).resolves.toBeUndefined();
  await expect(run!.bindSave('private-hash')).resolves.toBeUndefined();
  expect(warn.mock.calls.map(([line])=>JSON.parse(line).stage)).toEqual(['run_insert','event_write','save_binding']);
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret|private/);
 } finally {warn.mockRestore();}
});

test('existing-project runs are bound before the first activity event',async()=>{
 const {query,rpc}=storage();
 const run=await beginBuildRun(principal,{requestId:'request',identityHash:'identity',projectId:'project',baseRevision:'revision'});
 expect(run?.id).toBe('run');
 expect(query.upsert).toHaveBeenCalledWith(expect.objectContaining({project_id:'project',base_revision:'revision'}),expect.anything());
 expect(rpc).toHaveBeenCalledWith('agent_run_event',expect.objectContaining({p_phase:'preparing'}));
});
