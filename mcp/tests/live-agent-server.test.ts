jest.mock('@/mcp/auth',()=>({...jest.requireActual('@/mcp/auth'),adminClient:jest.fn()}));
import {adminClient} from '@/mcp/auth';
import {payloadHash} from '@/mcp/payload-hash';
import {beginBuildRun,registerCompletedBatchHook,observePlanningTool} from '@/lib/live-agent/server';
import {emptyDocument} from '@/mcp/document';
const principal={userId:'owner',tokenId:'token',projectIds:null,scopes:['projects:read','projects:write']};
function storage(){
 const query:Record<string,jest.Mock>={};
 for(const method of ['select','eq','upsert','update','abortSignal','gt','is']) query[method]=jest.fn(()=>query);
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

test('summary-enabled runs persist useful default phases and sanitize supplied public summaries',async()=>{
 process.env.LIVE_AGENT_CONTINUITY='true';
 try {
  const {rpc}=storage();
  const run=await beginBuildRun(principal,{requestId:'request',identityHash:'identity'});
  expect(rpc).toHaveBeenCalledWith('agent_run_event_with_summary',expect.objectContaining({p_phase:'preparing',p_summary:expect.objectContaining({effects:['Build request accepted. Preparing the workspace.'],elapsed_ms:expect.any(Number)})}));
  await run?.emit('building',{decision:'token=secret Keep circulation clear',summary:{effects:['password=hidden Draft staged'],checks:[],affected_entity_ids:[],safe_arguments:{operation_count:4}}});
  expect(rpc).toHaveBeenLastCalledWith('agent_run_event_with_summary',expect.objectContaining({p_summary:expect.objectContaining({safe_arguments:{operation_count:4}})}));
  expect(JSON.stringify(rpc.mock.calls.at(-1))).not.toMatch(/secret|hidden/);
 } finally {delete process.env.LIVE_AGENT_CONTINUITY;}
});

test('a healthy ownership lookup slower than 600 ms still records a project-bound run',async()=>{
 jest.useFakeTimers();
 const signals:AbortSignal[]=[];
 const timeout=jest.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{
  const controller=new AbortController();
  setTimeout(()=>controller.abort(new DOMException('Timed out','TimeoutError')),ms);
  return controller.signal;
 });
 try {
  const {query,rpc}=storage();
  query.abortSignal.mockImplementation(signal=>{signals.push(signal);return query;});
  query.maybeSingle.mockImplementation(()=>new Promise(resolve=>{
   const signal=signals.at(-1)!;
   signal.addEventListener('abort',()=>resolve({data:null,error:{message:'TimeoutError: request aborted'}}),{once:true});
   setTimeout(()=>resolve({data:{id:'project'},error:null}),900);
  }));
  const pending=beginBuildRun(principal,{requestId:'request',identityHash:'identity',projectId:'project'});
  await jest.advanceTimersByTimeAsync(900);
  expect((await pending)?.id).toBe('run');
  expect(rpc).toHaveBeenCalledWith('agent_run_event',expect.objectContaining({p_phase:'preparing'}));
  expect(timeout.mock.calls.every(([ms])=>ms===5000)).toBe(true);
 } finally {timeout.mockRestore();jest.clearAllTimers();jest.useRealTimers();}
});

test('a stalled ownership lookup remains bounded and reports a timeout without private error text',async()=>{
 jest.useFakeTimers();
 const warn=jest.spyOn(console,'warn').mockImplementation(()=>{});
 const timeout=jest.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{
  const controller=new AbortController();
  setTimeout(()=>controller.abort(),ms);
  return controller.signal;
 });
 try {
  const {query}=storage();let signal:AbortSignal;
  query.abortSignal.mockImplementation(value=>{signal=value;return query;});
  query.maybeSingle.mockImplementation(()=>new Promise(resolve=>{
   signal.addEventListener('abort',()=>resolve({data:null,error:{message:'TimeoutError: secret=private'}}),{once:true});
  }));
  const pending=beginBuildRun(principal,{requestId:'request',identityHash:'identity',projectId:'project'});
  await jest.advanceTimersByTimeAsync(5000);
  expect(await pending).toBeUndefined();
  expect(query.upsert).not.toHaveBeenCalled();
  expect(JSON.parse(warn.mock.calls[0][0])).toEqual({event:'live_agent_delivery_failed',stage:'project_lookup',code:'timeout'});
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret|private/);
 } finally {timeout.mockRestore();warn.mockRestore();jest.clearAllTimers();jest.useRealTimers();}
});

test('claiming a planning session is bound to the original account, token, request and project',async()=>{
 const {query}=storage();
 await beginBuildRun(principal,{requestId:'request',resumePlanning:true,projectId:'studio',identityHash:'preview'});
 expect(query.eq).toHaveBeenCalledWith('token_id','token');
 expect(query.eq).toHaveBeenCalledWith('owner_id','owner');
 expect(query.eq).toHaveBeenCalledWith('project_id','studio');
 expect(query.eq).toHaveBeenCalledWith('request_key',payloadHash({token:'token',request:'request',identity:'planning'}));
 expect(query.update).toHaveBeenCalledWith(expect.objectContaining({request_key:payloadHash({token:'token',request:'request',identity:'preview'})}));
});

test('discovery events require a matching planning session and omit tool arguments',async()=>{
 process.env.LIVE_AGENT_CONTINUITY='true';
 try {
  const {query,rpc}=storage();
  await observePlanningTool(principal,'run','get_build_schema');
  expect(rpc).not.toHaveBeenCalled();
  query.maybeSingle.mockResolvedValue({data:{request_id:'request',request_key:payloadHash({token:'token',request:'request',identity:'planning'})}});
  await observePlanningTool(principal,'run','search_catalog');
  expect(rpc).toHaveBeenCalledWith('agent_run_event_with_summary',expect.objectContaining({
   p_run:'run',p_owner:'owner',p_summary:{effects:['MCP · search catalog']},
  }));
 } finally {delete process.env.LIVE_AGENT_CONTINUITY;}
});
