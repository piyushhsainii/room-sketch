jest.mock('@/lib/live-agent/useRunEvents',()=>({useRunEvents:jest.fn()}));
jest.mock('@/components/live-agent/ArchitectAgentMenu.module.css',()=>({}));
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ArchitectSession} from '@/components/live-agent/ArchitectAgentMenu';
import {useRunEvents} from '@/lib/live-agent/useRunEvents';
import type {AgentRun,RunEvent} from '@/lib/live-agent/types';
const run={id:'run',phase:'saved',sequence:2} as AgentRun;
test('session shows concrete results, counts, elapsed time and revision without raw tool arguments',()=>{
 const events:RunEvent[]=[{run_id:'run',sequence:1,phase:'building',created_at:'2026-12-09T04:00:00Z',observed_summary:{effects:['Rooms added: 2'],checks:[],affected_entity_ids:[],safe_arguments:{floor_count:1,room_count:2,operation_count:8}}},
 {run_id:'run',sequence:2,phase:'saved',created_at:'2026-12-09T04:00:01Z',committed_revision:'00000000-0000-4000-8000-000000000001',observed_summary:{effects:['Workspace revision saved successfully.'],elapsed_ms:1200,checks:[],affected_entity_ids:[]}}];
 jest.mocked(useRunEvents).mockReturnValue({events,error:'',loaded:true});
 const html=renderToStaticMarkup(createElement(ArchitectSession,{run,connected:true}));
 expect(html).toContain('Build summary');expect(html).toContain('8 operations');expect(html).toContain('2 rooms');
 expect(html).toContain('Rooms added: 2');expect(html).toContain('1.2s from request');expect(html).toContain('Revision 00000000 saved');
});
test('historical phase-only events state missing detail instead of claiming specific operations',()=>{
 jest.mocked(useRunEvents).mockReturnValue({events:[{run_id:'run',sequence:1,phase:'building',created_at:'2026-12-09T04:00:00Z'}],error:'',loaded:true});
 const html=renderToStaticMarkup(createElement(ArchitectSession,{run,connected:false}));
 expect(html).toContain('Detailed operation results are unavailable');expect(html).not.toContain('Draft contains');
});
