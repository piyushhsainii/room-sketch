import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RunWatchActivityContent} from '@/components/live-agent/RunWatchActivity';
import type {AgentRun} from '../types';
const run:AgentRun={id:'run',project_id:null,base_revision:null,phase:'building',sequence:0,checkpoint_version:0,committed_revision:null,
 created_at:new Date().toISOString(),updated_at:new Date().toISOString(),expires_at:new Date(Date.now()+86400000).toISOString()};
const render=(extra:Partial<Parameters<typeof RunWatchActivityContent>[0]>={})=>renderToStaticMarkup(createElement(RunWatchActivityContent,{
 runId:'run',connected:true,retry:()=>{},events:[],error:'',loaded:false,...extra,
}));
test('initial HTML contains loading feedback instead of just the heading',()=>{
 expect(render()).toContain('Loading build activity');
});
test('unauthorized, unavailable, and retry states are visible',()=>{
 expect(render({error:'Sign in again',status:401})).toContain('href="/login"');
 expect(render({error:'Build unavailable',status:404})).toContain('Build unavailable');
 expect(render({error:'Refresh failed',status:503})).toContain('Retry activity');
});
test('empty active and inactive builds explain the absence of details',()=>{
 expect(render({run,loaded:true})).toContain('Waiting for the first confirmed build step');
 const inactive=render({run:{...run,phase:'inactive'},loaded:true});
 expect(inactive).toContain('Build inactive');expect(inactive).toContain('No activity details were recorded');expect(inactive).not.toContain('Receiving live updates');
});
test('completed runs expose confirmed revision and project; failed runs require attention',()=>{
 const completed=render({run:{...run,phase:'saved',project_id:'project',committed_revision:'receipt-revision'},loaded:true});
 expect(completed).toContain('Build completed');expect(completed).toContain('Confirmed saved revision: receipt-revision');expect(completed).toContain('href="/projects/project"');
 expect(render({run:{...run,phase:'needs_attention'},loaded:true})).toContain('Build needs attention');
 expect(render({run:{...run,phase:'conflict'},loaded:true})).toContain('Save conflict');
});
test('old runs and saved timelines never advertise live activity merely because transport is connected',()=>{
 const old=render({run:{...run,updated_at:new Date(Date.now()-180000).toISOString()},loaded:true,timeline:true});
 expect(old).toContain('No recent build updates');expect(old).not.toContain('Live activity');
 const saved=render({run:{...run,phase:'saved'},loaded:true,timeline:true});expect(saved).not.toContain('Live activity');
});
