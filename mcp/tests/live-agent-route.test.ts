jest.mock('@/lib/supabase/server',()=>({createServerSupabaseClient:jest.fn()}));
jest.mock('@/mcp/auth',()=>({adminClient:jest.fn()}));
import {GET} from '@/app/api/live-agent/runs/route';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {adminClient} from '@/mcp/auth';
const request=(query='')=>new Request('https://example.test/api/live-agent/runs'+query);
afterEach(()=>{delete process.env.LIVE_AGENT_SYNC;jest.clearAllMocks();});
test('disabled endpoint does not read authentication or storage',async()=>{
 expect((await GET(request())).status).toBe(404);expect(createServerSupabaseClient).not.toHaveBeenCalled();
});
test('requires cookie authentication and rejects owner override or malformed cursors',async()=>{
 process.env.LIVE_AGENT_SYNC='true';
 jest.mocked(createServerSupabaseClient).mockResolvedValue({auth:{getUser:async()=>({data:{user:null}})}} as never);
 expect((await GET(request())).status).toBe(401);
 expect((await GET(request('?owner_id=someone'))).status).toBe(400);
 expect((await GET(request('?after=-1'))).status).toBe(400);
 expect(adminClient).not.toHaveBeenCalled();
});
test('reads through owner RLS after owner-scoped receipt reconciliation; foreign run is unavailable',async()=>{
 process.env.LIVE_AGENT_SYNC='true';
 const query:{select:jest.Mock;eq:jest.Mock;maybeSingle:jest.Mock}={select:jest.fn(()=>query),eq:jest.fn(()=>query),maybeSingle:jest.fn(async()=>({data:null,error:null}))};
 const db={auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from:jest.fn(()=>query)};
 const rpc=jest.fn(async()=>({error:null}));
 jest.mocked(createServerSupabaseClient).mockResolvedValue(db as never);jest.mocked(adminClient).mockReturnValue({rpc} as never);
 const response=await GET(request('?run_id=00000000-0000-4000-8000-000000000001'));
 expect(response.status).toBe(404);expect(rpc).toHaveBeenCalledWith('agent_reconcile_runs',{p_owner:'owner'});
 expect(query.eq).toHaveBeenCalledWith('id','00000000-0000-4000-8000-000000000001');
});
