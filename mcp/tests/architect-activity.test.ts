import {activityEntries,mergeRunEvents,selectArchitectRuns} from '@/lib/live-agent/architect-activity';
import {presentTimeline} from '@/lib/live-agent/timeline-presentation';
import type {AgentRun,RunEvent} from '@/lib/live-agent/types';
const event=(sequence:number,extra:Partial<RunEvent>={}):RunEvent=>({run_id:'run',sequence,phase:'building',created_at:'2026-12-03T10:00:00Z',...extra});
test('editor activity only includes this project, unsaved editors show unsaved builds, dashboard shows all',()=>{
 const runs=[{id:'one',project_id:'project'},{id:'two',project_id:'another'},{id:'three',project_id:null}] as AgentRun[];
 expect(selectArchitectRuns(runs,'project',true).map(run=>run.id)).toEqual(['one']);
 expect(selectArchitectRuns(runs,undefined,true).map(run=>run.id)).toEqual(['three']);
 expect(selectArchitectRuns(runs,undefined,false)).toEqual(runs);
});
test('reconnect replays are deduplicated, ordered, bounded, and cannot inject another run',()=>{
 const first=event(2,{phase:'validating'});
 expect(mergeRunEvents([first],[event(3),event(1),event(2),event(4,{run_id:'other'}),event(-1)],'run')).toEqual([event(1),first,event(3)]);
 const many=mergeRunEvents([],Array.from({length:600},(_,i)=>event(i+1)),'run');
 expect(many).toHaveLength(500);expect(many[0].sequence).toBe(101);
});
test('logs show confirmed effects, checks and allowed arguments without reconstructing raw tool calls',()=>{
 const entries=activityEntries([event(1,{observed_summary:{effects:['Ground floor completed.'],checks:[{code:'openings',status:'passed',summary:'22 openings checked.'}],affected_entity_ids:[],safe_arguments:{operation_count:38,batch_count:2}}})]);
 const rows=presentTimeline(entries,'run','activity').rows;
 expect(rows[0]).toMatchObject({stage:'Building',observed:{effects:['Ground floor completed.'],safe_arguments:{operation_count:38}}});
 expect(presentTimeline(entries,'run','checks').rows).toHaveLength(1);
 expect(presentTimeline(entries,'run','decisions').rows).toHaveLength(0);
});
test('unsupported payloads are omitted and agent text remains sanitized in presentation',()=>{
 const entries=activityEntries([event(1,{observed_summary:{raw_geometry:[]} as never}),event(2,{decision_summary:'token=sk-private-value Build follows the existing hall.'})]);
 expect(entries).toHaveLength(1);
 expect(presentTimeline(entries,'run','decisions').rows[0].agentSummary).not.toContain('sk-private-value');
 expect(activityEntries([event(3,{created_at:undefined})])).toEqual([]);
});
