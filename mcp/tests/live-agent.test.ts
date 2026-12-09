import {canApplyCommittedRevision} from '@/lib/live-agent/revision-refresh';
import {beginBuildRun,registerCompletedBatchHook} from '@/lib/live-agent/server';
import {parseWorkspaceBuild,stageWorkspaceBuild,stageWorkspaceBuildObserved} from '@/mcp/workspace-build';
import {emptyDocument} from '@/mcp/document';
const principal={userId:'owner',tokenId:'token',projectIds:null,scopes:['projects:read']};
test('disabled run instrumentation never touches storage',async()=>{
 delete process.env.LIVE_AGENT_SYNC;
 expect(await beginBuildRun(principal,{requestId:'request',identityHash:'identity'})).toBeUndefined();
});
test('optional unavailable storage never blocks an accepted build',async()=>{
 process.env.LIVE_AGENT_SYNC='true';
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 delete process.env.NEXT_PUBLIC_SUPABASE_URL;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
 expect(await beginBuildRun(principal,{requestId:'request',identityHash:'identity'})).toBeUndefined();
 if(url)process.env.NEXT_PUBLIC_SUPABASE_URL=url;if(key)process.env.SUPABASE_SERVICE_ROLE_KEY=key;
 delete process.env.LIVE_AGENT_SYNC;
});
test('completed-batch extension observes each completed document and final validation, legacy staging stays identical',async()=>{
 const project={name:'Fixture',document:emptyDocument()};
 const build=parseWorkspaceBuild(JSON.stringify({batches:[[{op:'add_room',floor_id:'ground',ref:'room',label:'Hall',x:0,z:0,width:6,depth:5}],[{op:'add_floor',ref:'up',label:'Upper',height:3}]]}));
 const observed:unknown[]=[],phases:string[]=[];
 const run={id:'run',emit:async(phase:string)=>{phases.push(phase);},bindSave:async()=>{},completedBatch:async(batch:unknown)=>{observed.push(batch);}};
 const result=await stageWorkspaceBuildObserved(project,build,true,run);
 expect(observed).toHaveLength(3);
 expect(observed[0]).toMatchObject({batchIndex:0});expect(observed[2]).toMatchObject({final:true,batchIndex:2});
 expect(phases).toEqual(['building','building','validating']);expect(result).toEqual(stageWorkspaceBuild(project,build,true));
 const unregister=registerCompletedBatchHook(async()=>{});unregister();
});
test('committed refresh rejects typing, dirty drafts, saves, changed bases and superseded downloads',()=>{
 const before={base:'old',dirty:false,editingVersion:2,saving:false};
 expect(canApplyCommittedRevision(before,before,'new','new')).toBe(true);
 for(const now of [{...before,dirty:true},{...before,editingVersion:3},{...before,saving:true},{...before,base:'elsewhere'}])
  expect(canApplyCommittedRevision(before,now,'new','new')).toBe(false);
 expect(canApplyCommittedRevision(before,before,'newer','new')).toBe(false);
 expect(canApplyCommittedRevision({...before,dirty:true},before,'new','new')).toBe(false);
});

test('failed batches never publish a completed snapshot',async()=>{
 const project={name:'Fixture',document:emptyDocument()};
 const operation={op:'add_room',floor_id:'ground',ref:'duplicate',label:'Hall',x:0,z:0,width:6,depth:5};
 const build=parseWorkspaceBuild(JSON.stringify({batches:[[operation],[operation]]}));
 const completedBatch=jest.fn(async()=>{});
 await expect(stageWorkspaceBuildObserved(project,build,true,{id:'run',emit:async()=>{},bindSave:async()=>{},completedBatch})).rejects.toMatchObject({code:'duplicate_reference'});
 expect(completedBatch).toHaveBeenCalledTimes(1);
 expect(completedBatch).toHaveBeenCalledWith(expect.objectContaining({batchIndex:0}));
});
