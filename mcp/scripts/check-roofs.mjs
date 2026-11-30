import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, unlink, rmdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url), root = process.cwd();
const output = resolve(process.argv[2] ?? 'artifacts/doraemon-house');
const document = JSON.parse(await readFile(join(output, 'document.json'), 'utf8'));
const reuseServer = process.env.ROOF_TEST_USE_EXISTING === '1', coreOnly = process.env.ROOF_TEST_CORE_ONLY === '1';
const route = resolve(root, 'app/qa-roof-system'), port = reuseServer ? 3000 : 3152, debugPort = 9349;
const origin = `http://${reuseServer?'localhost':'127.0.0.1'}:${port}`;
let server, chrome, socket, created = false, outputLog = '';
const profile = resolve(root, '.roof-test-browser');
const fixture = `"use client";
import { useEffect, useRef, useState } from 'react';
import EditorPreview from '@/components/workspace/EditorPreview';
import { RoofControls } from '@/components/ui/RoofControls';
import { ReviewRepairControls } from '@/components/ui/ReviewRepairControls';
import { repairArchitecture } from '@/components/workspace/lib/architecture-review';
import * as THREE from 'three';
import type { DesignDocument } from '@/mcp/document';
const initial = ${JSON.stringify(document)} as unknown as DesignDocument;
Object.assign(initial.projectFloorPlan.floors[0].state.stairs[0],{x:5.12,z:1,width:.85,depth:3.8,rotation:Math.PI});
if(${coreOnly}){initial.sceneConfig.showFurniture=false;for(const f of initial.projectFloorPlan.floors){f.state.furniture=[];f.state.lights=[];f.state.outdoorObjects=[];}}
export default function RoofTest() {
 const [roof, setRoof] = useState(initial.projectFloorPlan.roof), [inspection, setInspection] = useState<'solid'|'cutaway'|'xray'>('solid');
 const [plan, setPlan] = useState(initial.projectFloorPlan);
 const scene = useRef(null), root = useRef(null);
 useEffect(()=>{ (window as any).__setTestInspection=setInspection;(window as any).__setTestStair=(patch:any)=>setPlan(p=>({...p,floors:p.floors.map((f,i)=>i?{...f,visible:false}:{...f,state:{...f.state,stairs:f.state.stairs.map((s,j)=>j?s:{...s,...patch})}})}));(window as any).__roofScene=scene;(window as any).__roofRoot=root;(window as any).__roofThree=THREE;return()=>{delete (window as any).__setTestInspection;delete (window as any).__setTestStair;delete (window as any).__roofScene;delete (window as any).__roofRoot;delete (window as any).__roofThree}},[]);
 return <main style={{height:'100vh',display:'flex',flexDirection:'column'}}>
  <header style={{display:'flex',gap:24,padding:16,background:'#FBF8F2',zIndex:1}}>
   <RoofControls roof={roof} floors={plan.floors} activeFloorId={plan.activeFloorId} onChange={setRoof} inspection={inspection} onPreviewRoof={()=>{setInspection('solid');setRoof(r=>({...r,visible:true}))}}/>
   <ReviewRepairControls plan={plan} onRepair={()=>setPlan(repairArchitecture(plan).plan)}/>
   <button onClick={()=>setInspection(i=>i==='solid'?'cutaway':'solid')}>Toggle cutaway</button>
   <output style={{display:'none'}} data-testid="roof-state">{JSON.stringify(roof)}</output>
  </header><div style={{flex:1,minHeight:0}}>
   <EditorPreview sceneRef={scene} exportRootRef={root} floors={plan.floors} activeFloorId={plan.activeFloorId} activeFp={plan.floors[0].state}
    sceneConfig={initial.sceneConfig} viewMode="stacked-full" showUnderlay={false} inspection={inspection} {...({xrayOpacity:.24} as any)} roof={roof} designed cutoutDrawInProgress={false}/>
  </div>
 </main>;
}`;
async function eventually(check, label) {
 for(let i=0;i<150;i++){const value=await check();if(value)return value;if(server?.exitCode!=null)throw Error(outputLog);await delay(500);}
 throw Error(`Timed out: ${label}. ${outputLog.slice(-1400)}`);
}
async function stop(child) {
 if(!child||child.exitCode!==null)return;
 if(process.platform==='win32') await new Promise(done=>spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('exit',done));
 else child.kill();
}
try {
 await mkdir(route);created=true;await writeFile(join(route,'page.tsx'),fixture);
 if(!reuseServer){server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','-p',String(port),'-H','127.0.0.1'],{cwd:root,env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 for(const stream of [server.stdout,server.stderr])stream.on('data',data=>{outputLog=(outputLog+data).slice(-10000)});}
 await eventually(async()=>{try{return(await fetch(`${origin}/qa-roof-system`)).ok}catch{return false}},'Next fixture');
 chrome=spawn(process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless','--no-first-run','--disable-background-networking','--enable-unsafe-swiftshader',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
 const tab=await eventually(async()=>{try{return(await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r=>r.json())).find(t=>t.type==='page')}catch{return false}},'Chrome');
 socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((done,reject)=>{socket.onopen=done;socket.onerror=reject});
 const waiting=new Map();let sequence=0;
 socket.onmessage=event=>{const reply=JSON.parse(event.data),request=waiting.get(reply.id);if(!request)return;waiting.delete(reply.id);reply.error?request.reject(Error(reply.error.message)):request.done(reply.result)};
 const send=(method,params={})=>new Promise((done,reject)=>{waiting.set(++sequence,{done,reject});socket.send(JSON.stringify({id:sequence,method,params}))});
 const evaluate=async expression=>{const reply=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(reply.exceptionDetails)throw Error(reply.exceptionDetails.exception?.description??'Browser exception');return reply.result.value};
 await send('Emulation.setDeviceMetricsOverride',{width:1200,height:850,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:`${origin}/qa-roof-system`});
 await eventually(()=>evaluate(`!!document.querySelector('canvas') && !!document.querySelector('[aria-label="Roof settings"]')`).catch(()=>false),'roof controls and WebGL');
 await eventually(()=>evaluate(`!!window.__roofScene?.current?.getCurrentView()`),'camera');
 await evaluate(`window.__roofScene.current.flyTo({id:'roof-iso',label:'House',position:[22,16,24],target:[6,3,5]});true`);
 await delay(2000);
 const geometry = await evaluate(`(()=>{
  const root=window.__roofRoot.current, T=window.__roofThree;let scene=root;while(scene.parent)scene=scene.parent;scene.updateMatrixWorld(true);
  const rooms=${JSON.stringify(document.projectFloorPlan.floors[1].state.rooms)};
  const openings=${JSON.stringify(document.projectFloorPlan.floors[1].state.openings.filter(o=>o.type==='door'))};
  return openings.map(op=>{const host=rooms.find(r=>r.id===op.roomId),x=op.wall==='east'?host.x+host.width:host.x,z=host.z+op.position;
   const meshes=[];scene.traverse(m=>{if(m.isMesh&&m.userData.walkBlocker&&m.userData.workspaceId?.includes('::wall::'))meshes.push(m)});
   const ray=new T.Raycaster(new T.Vector3(x-.5,3.7,z),new T.Vector3(1,0,0),0,1);
   const count=[];scene.traverse(m=>{if(m.userData.workspaceId===op.id)count.push(m)});
   const box=new T.Box3().setFromObject(count[0]);
   return {wallHits:ray.intersectObjects(meshes,false).length,leaves:count.length,top:box.max.y,bottom:box.min.y};
  });})()`);
 assert.equal(geometry.length,2);
 for(const door of geometry){assert.equal(door.wallHits,0,'both halves of shared wall must be cut');assert.equal(door.leaves,1,'render one canonical door');assert.ok(door.top<5.1,'door rail must stay below upper ceiling');assert.ok(door.bottom<2.8,'door reaches upper floor');}
 await evaluate(`Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.includes('Review & repair')).click();true`);
 assert.ok(await evaluate(`document.body.innerText.includes('Door open/closed state is missing')`),'legacy door check appears');
 await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('safe repair')).click();true`);
 await eventually(()=>evaluate(`document.body.innerText.includes('No architectural issues found.')`),'safe repairs applied');
 await evaluate(`Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.includes('Review & repair')).click();true`);
 const capture=async name=>{const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(join(output,name),Buffer.from(screenshot.data,'base64'))};
 await capture('editor-exterior.png');
 await evaluate(`document.fonts.ready.then(()=>true)`);
 const font=await evaluate(`({family:getComputedStyle(document.body).fontFamily,loaded:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)})`);
 assert.ok(font.family.toLowerCase().includes('inter'),'existing local Inter is active globally');
 assert.ok(font.loaded.some(f=>f.toLowerCase().includes('inter')&&!f.toLowerCase().includes('fallback')),'Inter font file is loaded');
 const openingState=()=>evaluate(`(()=>{let scene=window.__roofRoot.current;while(scene.parent)scene=scene.parent;scene.updateMatrixWorld(true);const T=window.__roofThree,floors=[],ceilings=[];scene.traverse(m=>{if(!m.isMesh)return;if(m.userData.walkSurface&&m.userData.workspaceId===${JSON.stringify(document.projectFloorPlan.floors[1].state.rooms.find(r=>r.label==='Landing').id)})floors.push(m);if(m.userData.ceiling&&m.userData.roomId===${JSON.stringify(document.projectFloorPlan.floors[0].state.rooms.find(r=>r.label==='Hall').id)})ceilings.push(m)});const down=new T.Raycaster(new T.Vector3(5.545,3,2),new T.Vector3(0,-1,0),0,.5),up=new T.Raycaster(new T.Vector3(5.545,2.3,2),new T.Vector3(0,1,0),0,.5);const floorHits=down.intersectObjects(floors,false).length,ceilingHits=up.intersectObjects(ceilings,false).length;down.ray.origin.x=6.4;return{floorHits,ceilingHits,aisleHits:down.intersectObjects(floors,false).length,floors:floors.length,ceilings:ceilings.length}})()`);
 const opening=await openingState();assert.ok(opening.floors>0&&opening.ceilings>0,'floor and ceiling exist around stair');assert.equal(opening.floorHits,0,'destination floor has stair opening');assert.equal(opening.ceilingHits,0,'source ceiling has stair opening');assert.ok(opening.aisleHits>0,'landing aisle remains solid');
 const wallState=()=>evaluate(`(()=>{let scene=window.__roofRoot.current;while(scene.parent)scene=scene.parent;const result=[];scene.traverse(m=>{if(m.isMesh&&(m.userData.workspaceId?.includes('::wall::')||m.userData.inspectionWall))for(const material of Array.isArray(m.material)?m.material:[m.material])if(material)result.push({id:material.uuid,version:material.version,opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite})});return result})()`);
 let previousWalls=await wallState();
 for(const mode of ['xray','solid','cutaway','xray','solid']){
  await evaluate(`window.__setTestInspection(${JSON.stringify(mode)});true`);
  await eventually(async()=>{const walls=await wallState();return walls.length>0&&walls.every(m=>mode==='xray'?m.transparent&&m.opacity<1&&!m.depthWrite:!m.transparent&&m.opacity===1)},'inspection material transition '+mode);
  const walls=await wallState();
  if(mode==='xray')for(const material of walls){const before=previousWalls.find(m=>m.id===material.id);if(before&&!before.transparent)assert.ok(material.version>before.version,'transparency refreshes cached opaque shader')}
  const cut=await openingState();assert.equal(cut.floorHits,0,'stair floor opening survives '+mode);assert.equal(cut.ceilingHits,0,'stair ceiling opening survives '+mode);assert.ok(cut.aisleHits>0,'aisle remains solid in '+mode);
  if(mode==='xray')await capture('editor-xray-transition.png');previousWalls=walls;
 }
 console.log('PASS stair floor/ceiling openings, landing aisle, direct Solid/X-Ray transitions and original Inter loading',JSON.stringify({opening,font}));
 if(!coreOnly){
 await evaluate(`document.querySelector('[aria-label="Roof settings"]').click(); true`);
 await eventually(()=>evaluate(`!!document.querySelector('.ra-roof-controls')`),'roof dialog');
 const anchor=await evaluate(`(()=>{const a=document.querySelector('[aria-label="Roof settings"]').getBoundingClientRect(),p=document.querySelector('.ra-roof-controls').getBoundingClientRect();return {buttonBottom:a.bottom,panelTop:p.top,buttonLeft:a.left,panelLeft:p.left}})()`);
 assert.ok(Math.abs(anchor.panelTop-anchor.buttonBottom-8)<1,'dropdown opens below Roof button');
 assert.ok(Math.abs(anchor.panelLeft-anchor.buttonLeft)<1,'dropdown is anchored horizontally');
 await capture('editor-roof-controls.png');
 const hasRoof=floorId=>evaluate(`(()=>{let s=window.__roofRoot.current;while(s.parent)s=s.parent;const g=s.getObjectByName('roof-'+${JSON.stringify(floorId)});return !!g&&g.children.length>0})()`);
 await evaluate(`document.querySelector('[aria-label="Roof on First Floor"]').click();true`);
 await eventually(async()=>!await hasRoof(document.projectFloorPlan.floors[1].id),'upper roof hidden');
 assert.ok(await hasRoof(document.projectFloorPlan.floors[0].id),'ground roof remains visible');
 await evaluate(`document.querySelector('[aria-label="Roof on First Floor"]').click();true`);
 await eventually(()=>hasRoof(document.projectFloorPlan.floors[1].id),'upper roof restored');
 await evaluate(`document.querySelector('[aria-label="Roof on Ground Floor"]').click();true`);
 await eventually(async()=>!await hasRoof(document.projectFloorPlan.floors[0].id),'ground roof hidden');
 assert.ok(await hasRoof(document.projectFloorPlan.floors[1].id),'upper roof remains visible');
 await evaluate(`document.querySelector('[aria-label="Roof on Ground Floor"]').click();true`);
 await eventually(()=>hasRoof(document.projectFloorPlan.floors[0].id),'ground roof restored');
 await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));true`);
 await eventually(()=>evaluate(`!document.querySelector('.ra-roof-controls')`),'outside click closes dropdown');
 await evaluate(`document.querySelector('[aria-label="Roof settings"]').click();true`);
 await eventually(()=>evaluate(`!!document.querySelector('.ra-roof-controls')`),'reopen dropdown');
 const change=async(label,value)=>evaluate(`(()=>{const element=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]');const setter=Object.getOwnPropertyDescriptor(element instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(element,${JSON.stringify(value)});element.dispatchEvent(new Event('change',{bubbles:true}));element.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
 const fingerprint=()=>evaluate(`(()=>{let scene=window.__roofRoot.current;while(scene.parent)scene=scene.parent;let hash=0;scene.traverse(g=>{if(g.name.startsWith('roof-'))g.traverse(m=>{if(m.isMesh)for(const v of m.geometry.attributes.position.array)hash=(hash*31+Math.round(v*10000))|0})});return hash})()`);
 const beforeShape=await fingerprint();
 await change('Roof section','building');
 await change('Roof shape','hip');
 await eventually(()=>evaluate(`JSON.parse(document.querySelector('output').textContent).type==='hip'`),'shape edit');
 await eventually(()=>evaluate(`JSON.parse(document.querySelector('output').textContent).sections.every(s=>s.type==='hip')`),'whole roof sections update');
 await eventually(async()=>await fingerprint()!==beforeShape,'roof mesh changes with shape');
 const beforePitch=await fingerprint();
 await change('Pitch (degrees)','22');
 await change('Roof finish','wood-oak');
 await change('Roof color','#4a2304');
 await eventually(async()=>await fingerprint()!==beforePitch,'roof mesh changes with pitch');
 await change('Pitch (degrees)','36');
 await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Done').click();true`);
 await delay(1000);await capture('editor-all-hip-wood.png');
 await evaluate(`document.querySelector('[aria-label="Roof settings"]').click();true`);
 await eventually(()=>evaluate(`!!document.querySelector('.ra-roof-controls')`),'reopen roof dialog');
 await change('Roof section',document.projectFloorPlan.roof.sections[0].id);
 await change('Roof shape','shed');
 await eventually(()=>evaluate(`JSON.parse(document.querySelector('output').textContent).sections[0].type==='shed'`),'section edit');
 assert.equal(await evaluate(`JSON.parse(document.querySelector('output').textContent).sections.slice(1).every(s=>s.type==='hip'&&s.pitch===36)`),true,'section editing leaves others unchanged');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:700,deviceScaleFactor:1,mobile:true});
 assert.ok(await evaluate(`(()=>{const d=document.querySelector('.ra-roof-controls'),f=d.querySelector('footer'),b=d.getBoundingClientRect(),fb=f.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&fb.bottom<=innerHeight})()`),'mobile dialog and actions fit viewport');
 await capture('editor-roof-mobile.png');
 await send('Emulation.setDeviceMetricsOverride',{width:1200,height:850,deviceScaleFactor:1,mobile:false});
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await eventually(()=>evaluate(`!document.querySelector('.ra-roof-controls')`),'Escape closes roof dialog');
 await delay(1000);
 await capture('editor-edited-hip-roof.png');
 await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Toggle cutaway').click();true`);
 await capture('editor-cutaway.png');
 await evaluate(`document.querySelector('[aria-label="Roof settings"]').click();true`);
 await eventually(()=>evaluate(`document.body.innerText.includes('Roofs are hidden in X-Ray and Cutaway')`),'hidden view explanation');
 await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Preview roof').click();true`);
 await eventually(()=>evaluate(`!document.querySelector('.ra-roof-controls')`),'Preview roof closes dialog');
 await eventually(()=>evaluate(`(()=>{let s=window.__roofRoot.current;while(s.parent)s=s.parent;let found=false;s.traverse(g=>{if(g.name.startsWith('roof-'))found=true});return found})()`),'Preview roof restores Solid geometry');
 assert.equal(await evaluate(`document.body.innerText.includes('Application error')`),false);
 await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Toggle cutaway').click();window.__setTestStair({x:5.12,z:1,width:.85,depth:3.8,rotation:Math.PI,tread:{mode:'closed',thickness:.04},railing:{enabled:true,side:'left',style:'glass',height:.95,railingWidth:.03,color:'#5b5550'}});true`);
 await delay(800);
 const stairId=document.projectFloorPlan.floors[0].state.stairs[0].id;
 const stairState=()=>evaluate(`(()=>{let scene=window.__roofRoot.current;while(scene.parent)scene=scene.parent;scene.updateMatrixWorld(true);let g;scene.traverse(o=>{if(o.userData.workspaceId===${JSON.stringify(stairId)})g=o});const T=window.__roofThree,steps=[];let count=0;g.traverse(m=>{if(m.isMesh){count++;if(m.userData.walkSurface){const b=new T.Box3().setFromObject(m);steps.push({top:b.max.y,thickness:b.max.y-b.min.y,z:(b.min.z+b.max.z)/2})}}});return {count,steps}})()`);
 const closed=await stairState();
 assert.equal(closed.steps.length,15);assert.ok(Math.abs(Math.max(...closed.steps.map(s=>s.top))-2.7)<.001,'top tread meets landing with custom thickness');
 assert.ok(closed.steps.every(s=>Math.abs(s.thickness-.04)<.001),'custom thickness is honored');
 assert.ok(closed.steps[0].z>closed.steps.at(-1).z,'flight starts on entrance side');
 await evaluate(`window.__roofScene.current.flyTo({id:'hall-stair',label:'Hall stair',position:[8,6,9],target:[5.7,1.3,3]});true`);await delay(1200);await capture('hall-stair-closed-glass.png');
 for(const type of ['stairs-straight','stairs-l','stairs-u','stairs-spiral','stairs-ramp','elevator']){
  const seen=new Set();
  for(const style of (type==='elevator'?['baluster']:['baluster','glass','cable','solid-panel','criss-cross'])){
   await evaluate(`window.__setTestStair({type:${JSON.stringify(type)},x:4,z:1,width:${type==='stairs-l'?4:2.2},depth:${type==='stairs-spiral'?2.2:4},rotation:0,railing:{enabled:true,side:'both',style:${JSON.stringify(style)},height:.95}});true`);await delay(150);
   const result=await stairState();assert.ok(result.count>0,type+' renders');seen.add(result.count);
  }
  if(type!=='elevator')assert.ok(seen.size>=3,type+' railing styles produce distinct geometry');
 }
 console.log('PASS stair types, railing styles, closed-tread landing height and entrance direction');
 console.log('PASS WebGL shared wall cuts, single door leaves, rail height, automatic review/repair, exterior, roof controls and cutaway',JSON.stringify(geometry));
 }
} finally {
 socket?.close();await stop(chrome);await stop(server);
 assert.equal(route,resolve(root,'app/qa-roof-system'));
 if(created){
  await unlink(join(route,'page.tsx'));await rmdir(route);
  for(const file of ['.next/dev/types/app/qa-roof-system/page.ts','.next/dev/types/validator.ts'])await unlink(resolve(root,file)).catch(error=>{if(error.code!=='ENOENT')throw error});
 }
 // Keep this isolated browser profile for inspection; never remove a user browser profile.
}
