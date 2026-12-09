jest.mock('@/mcp/auth',()=>({...jest.requireActual('@/mcp/auth'),adminClient:jest.fn()}));
import {adminClient} from '@/mcp/auth';
import {readBuildActivity} from '../build-activity';
const principal={userId:'owner',tokenId:'token',projectIds:null,scopes:['projects:read']};
function storage(projectId:string|null='project') {
 const run:{[key:string]:jest.Mock}={};
 for(const method of ['select','eq','abortSignal'])run[method]=jest.fn(()=>run);
 run.maybeSingle=jest.fn(async()=>({data:{id:'run',project_id:projectId,phase:'building',sequence:2},error:null}));
 const events:{[key:string]:jest.Mock}={};
 for(const method of ['select','eq','gt','order','limit'])events[method]=jest.fn(()=>events);
 events.abortSignal=jest.fn(async()=>({data:[{run_id:'run',sequence:1,phase:'building',created_at:'2026-12-09T04:00:00Z',
  observed_summary:{effects:['token=private Draft completed'],safe_arguments:{room_count:2,floor_count:1}},decision_summary:'password=hidden Preserve access',raw_payload:'do not return'}],error:null}));
 jest.mocked(adminClient).mockReturnValue({from:jest.fn(table=>table==='agent_runs'?run:events)} as never);
 return {run,events};
}
beforeEach(()=>{process.env.LIVE_AGENT_SYNC='true';process.env.LIVE_AGENT_CONTINUITY='true'});
afterEach(()=>{delete process.env.LIVE_AGENT_SYNC;delete process.env.LIVE_AGENT_CONTINUITY;jest.clearAllMocks()});
test('MCP reads persisted, sanitized owner-scoped activity with bounded cursor pagination',async()=>{
 const {run,events}=storage();const result=await readBuildActivity(principal,'run',0,1);
 expect(run.eq).toHaveBeenCalledWith('owner_id','owner');expect(events.limit).toHaveBeenCalledWith(2);
 expect(result).toMatchObject({next_sequence:1,has_more:false,page_summary:{counts:{room_count:2}}});
 expect(JSON.stringify(result)).not.toMatch(/private|hidden|raw_payload|do not return/);
});
test('foreign or project-restricted sessions are rejected before reading events',async()=>{
 const {run,events}=storage();run.maybeSingle.mockResolvedValueOnce({data:null,error:null});
 await expect(readBuildActivity(principal,'run')).rejects.toMatchObject({code:'not_found'});
 await expect(readBuildActivity({...principal,projectIds:['other']},'run')).rejects.toMatchObject({code:'not_found'});
 expect(events.select).not.toHaveBeenCalled();
 storage(null);await expect(readBuildActivity({...principal,projectIds:['project']},'run')).rejects.toMatchObject({code:'not_found'});
});
test('missing read scope and disabled activity do not touch storage',async()=>{
 await expect(readBuildActivity({...principal,scopes:[]},'run')).rejects.toMatchObject({code:'insufficient_scope'});
 process.env.LIVE_AGENT_SYNC='false';await expect(readBuildActivity(principal,'run')).rejects.toMatchObject({code:'unavailable'});
 expect(adminClient).not.toHaveBeenCalled();
});
