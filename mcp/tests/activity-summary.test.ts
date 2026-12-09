import { emptyDocument } from '../document';
import { parseWorkspaceBuild, stageWorkspaceBuildObserved } from '../workspace-build';
import { documentActivitySummary, operationEffects, phaseActivitySummary, failureActivitySummary } from '@/lib/live-agent/activity-summary';
import { summarizeArchitectSession } from '@/lib/live-agent/architect-activity';
import type { BuildRunContext } from '@/lib/live-agent/server';
import type { RunEvent } from '@/lib/live-agent/types';

test('document summaries contain observed counts, never geometry, names or raw arguments', () => {
 const document=emptyDocument();
 document.projectFloorPlan.floors[0].state.rooms=[{id:'room',label:'password=hidden',x:0,z:0,width:4,depth:4}];
 const summary=documentActivitySummary(document,['Draft built']);
 expect(summary.safe_arguments).toMatchObject({floor_count:1,room_count:1,furniture_count:0});
 expect(JSON.stringify(summary)).not.toMatch(/hidden|width|depth|label|room_id/);
 expect(operationEffects([{op:'add_room'},{op:'add_room'},{op:'place_furniture'}])).toEqual(['Rooms added: 2','Furniture items placed: 1']);
});

test('each completed batch emits actual operations and resulting draft counts before validation', async () => {
 const build=parseWorkspaceBuild(JSON.stringify({batches:[[
  {op:'add_room',floor_id:'ground',ref:'hall',label:'Hall',x:0,z:0,width:4,depth:4},
 ],[{op:'add_room',floor_id:'ground',ref:'study',label:'Study',x:4,z:0,width:4,depth:4}]]}));
 const emit=jest.fn(),completedBatch=jest.fn();
 await stageWorkspaceBuildObserved({name:'Test',document:emptyDocument()},build,true,{id:'run',emit,completedBatch,bindSave:jest.fn()} as BuildRunContext);
 expect(emit.mock.calls[0]).toMatchObject(['building',{key:'batch:0',summary:{effects:['Batch 1 of 2 completed.','Rooms added: 1'],safe_arguments:{room_count:1}}}]);
 expect(emit.mock.calls[1]).toMatchObject(['building',{key:'batch:1',summary:{safe_arguments:{room_count:2}}}]);
 expect(emit.mock.calls[2]).toEqual(['validating']);
 expect(completedBatch.mock.calls.at(-1)?.[0].final).toBe(true);
});

test('phase and failure summaries provide bounded public results without leaking error messages', () => {
 expect(phaseActivitySummary('saved',1234).effects[0]).toContain('saved successfully');
 expect(phaseActivitySummary('building',100,{effects:['token=secret Completed draft'],checks:[],affected_entity_ids:[]}).effects[0]).not.toContain('secret');
 expect(failureActivitySummary({code:'revision_conflict',message:'password=secret'})).toMatchObject({error_code:'revision_conflict',checks:[{status:'failed'}]});
 expect(JSON.stringify(failureActivitySummary(new Error('token=private')))).not.toContain('private');
});

test('session summary deduplicates replayed checks, uses latest counts and distinguishes legacy activity', () => {
 const event=(sequence:number,observed_summary:RunEvent['observed_summary']):RunEvent=>({run_id:'run',sequence,phase:'building',created_at:'2026-12-09T04:00:00Z',observed_summary});
 const first=event(1,phaseActivitySummary('building',0,{effects:['Started'],checks:[],affected_entity_ids:[],safe_arguments:{operation_count:38,batch_count:2}}));
 const later=event(2,{effects:['token=secret Batch completed'],affected_entity_ids:[],safe_arguments:{floor_count:2,room_count:6},checks:[{code:'layout',status:'passed',summary:'Clear'}]});
 const result=summarizeArchitectSession([first,later,later], 'run');
 expect(result).toMatchObject({operationCount:38,batchCount:2,counts:{floor_count:2,room_count:6},hasDetails:true});
 expect(result.checks).toHaveLength(1);expect(result.latestEffect).not.toContain('secret');
 expect(summarizeArchitectSession([event(1,null)],'run').hasDetails).toBe(false);
 expect(summarizeArchitectSession([{...later,run_id:'other'}],'run').counts).toBeUndefined();
});
