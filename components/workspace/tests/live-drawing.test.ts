import { drawingSteps, visiblePlan, tracePoints } from '@/lib/live-agent/drawing';
import { checkpointFixture } from '@/lib/live-agent/checkpoint-fixtures';
import { incomingBuild, watchPath, projectBuild } from '@/lib/live-agent/watch-link';
import type { AgentRun } from '@/lib/live-agent/types';

function studio() {
  const fp = checkpointFixture(2).document.projectFloorPlan.floors[0].state;
  fp.openings.push({id:'entry',roomId:'hall',wall:'south',position:1,width:.9,height:2.1,
    sillHeight:0,type:'door',variant:'door',swingDirection:'inward'});
  fp.furniture.push(
    {id:'sofa',type:'sofa',x:3,z:.8,rotation:0,scale:1},
    {id:'table',type:'coffee_table',x:3,z:2,rotation:0,scale:1},
    {id:'plant',type:'plant',x:5.5,z:.6,rotation:0,scale:1});
  return fp;
}

test('walls draw at constant speed around corners, then doors and placements use world coordinates',()=>{
  const fp = studio();
  const steps = drawingSteps(fp);
  expect(tracePoints(steps[0].points,.5).at(-1)).toEqual({x:6,z:5});
  expect(steps[1].points).toEqual([{x:1,z:5}]);
  expect(drawingSteps(fp,['hall','table','sofa'])[1].id).toBe('table');
  const partial = visiblePlan(fp,new Set(['entry','table']));
  expect(partial.openings).toHaveLength(0);
  expect(partial.furniture).toHaveLength(2);
  expect(fp.furniture).toHaveLength(3);
  expect(visiblePlan(fp,new Set())).toBe(fp);
});
test('a repeated checkpoint preserves stroke identity, a moved host also moves its opening',()=>{
  const fp = studio();
  const before = drawingSteps(fp);
  fp.rooms[0].x+=1;
  const after = drawingSteps(fp);
  expect(before[1].signature).not.toBe(after[1].signature);
  expect(before[2].signature).toBe(after[2].signature);
});
test('watch launch is scoped to new runs and routes to the project when available',()=>{
  const run = {id:'build',project_id:'studio',phase:'preparing'} as AgentRun;
  expect(incomingBuild([run],new Set(),'other')).toBeUndefined();
  expect(incomingBuild([run],new Set(['build']))).toBeUndefined();
  expect(incomingBuild([{...run,phase:'saved'}],new Set())).toBeUndefined();
  expect(incomingBuild([run],new Set(),'studio')).toBe(run);
  expect(watchPath(run)).toBe('/projects/studio');
  expect(watchPath({...run,project_id:null})).toBe('/projects/build');
});

test('new designs keep the same project URL through first save and ignore completed revisions',()=>{
  const now=Date.now();
  const draft={id:'build',project_id:null,phase:'building',base_revision:null,updated_at:new Date(now).toISOString(),
    expires_at:new Date(now+60000).toISOString()} as AgentRun;
  const saved={...draft,project_id:'build',phase:'saved' as const,committed_revision:'rev'};
  expect(watchPath(draft)).toBe(watchPath(saved));
  expect(projectBuild([draft],'build',null,now)).toBe(draft);
  expect(projectBuild([draft],'other',null,now)).toBeUndefined();
  expect(projectBuild([saved],'build',null,now)).toBe(saved);
  expect(projectBuild([saved],'build','rev',now)).toBeUndefined();
  expect(projectBuild([draft],'build',null,now+60001)).toBeUndefined();
  expect(projectBuild([{...draft,project_id:'studio',base_revision:'old'}],'studio','new',now)).toBeUndefined();
});
