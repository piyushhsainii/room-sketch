// Production WebGL benchmark. Isolated browser; no account writes or deployment.
const fs = require('node:fs'), path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const label = process.argv[2] || 'baseline';
const output = path.join(root, 'artifacts/render-performance', label);
fs.mkdirSync(output, { recursive: true });
const children = [], logs = [];
function start(cmd, args, env, name) {
  const fd = fs.openSync(path.join(output, name + '.log'), 'w'); logs.push(fd);
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', fd, fd] });
  children.push(child); child.on('error', e => console.error(name, e.message));
}
const delay = ms => new Promise(r => setTimeout(r, ms));
async function wait(url) { for (let i = 0; i < 100; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch {} await delay(300); } throw Error('Service not ready'); }
async function connection(url) {
  const ws = new WebSocket(url), pending = new Map(); let sequence = 0;
  ws.onmessage = event => { const r = JSON.parse(event.data); if (!r.id) return; const p = pending.get(r.id); if (!p) return; pending.delete(r.id); clearTimeout(p.timer); r.error ? p.reject(Error(JSON.stringify(r.error))) : p.resolve(r.result); };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  return { close: () => ws.close(), call: (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 90000);
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params, sessionId }));
  }) };
}
const instrumentation = `(() => {
  const p = window.__renderProfile = {draws:0,instanced:0,offscreen:0,triangles:0,textures:0,peakTextures:0,programs:0,pointLights:0,spotLights:0,lost:0,samples:[],measure:false};
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(...args) {
    const gl = original.apply(this,args); if (!gl || !args[0].startsWith('webgl') || !this.isConnected || gl.__profiled) return gl;
    gl.__profiled=true; p.gl=gl; let offscreen=false;
    this.addEventListener('webglcontextlost',()=>p.lost++);
    const hook=(name, fn)=>{const old=gl[name];gl[name]=function(...a){fn(...a);return old.apply(this,a)}};
    hook('bindFramebuffer',(_,fb)=>{offscreen=!!fb});
    hook('drawElements',(mode,count)=>{p.draws++;if(offscreen)p.offscreen++;if(mode===gl.TRIANGLES)p.triangles+=count/3});
    hook('drawArrays',(mode,_,count)=>{p.draws++;if(offscreen)p.offscreen++;if(mode===gl.TRIANGLES)p.triangles+=count/3});
    hook('drawElementsInstanced',(mode,count,_,__,instances)=>{p.draws++;p.instanced++;if(offscreen)p.offscreen++;if(mode===gl.TRIANGLES)p.triangles+=count*instances/3});
    hook('drawArraysInstanced',(mode,_,count,instances)=>{p.draws++;p.instanced++;if(offscreen)p.offscreen++;if(mode===gl.TRIANGLES)p.triangles+=count*instances/3});
    hook('createTexture',()=>{p.textures++;p.peakTextures=Math.max(p.peakTextures,p.textures)});
    hook('deleteTexture',()=>p.textures--);
    hook('linkProgram',()=>p.programs++);
    hook('shaderSource',(_,source)=>{const points=source.match(/pointLights\\[\\s*([0-9]+)\\s*\\]/);if(points)p.latestPointLights=+points[1];p.pointLights=Math.max(p.pointLights,+(points?.[1]||0));p.spotLights=Math.max(p.spotLights,+(source.match(/spotLights\\[\\s*([0-9]+)\\s*\\]/)?.[1]||0))});
    const ext=gl.getExtension('WEBGL_debug_renderer_info');p.renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    return gl;
  };
  let previous=performance.now(),draws=0,instanced=0,offscreen=0,triangles=0;
  function frame(t){if(p.measure)p.samples.push({ms:t-previous,draws:p.draws-draws,instanced:p.instanced-instanced,offscreen:p.offscreen-offscreen,triangles:p.triangles-triangles});previous=t;draws=p.draws;instanced=p.instanced;offscreen=p.offscreen;triangles=p.triangles;requestAnimationFrame(frame)}requestAnimationFrame(frame);
})()`;
async function main() {
  const command = process.env.PROFILE_DEV === 'true' ? ['dev','--webpack'] : ['start'];
  start(process.execPath, ['node_modules/next/dist/bin/next',...command,'-p','3140','-H','127.0.0.1'], { MCP_WEBGL_REVIEW:'true', MCP_RENDER_BENCHMARK:'true' }, 'app');
  const gpuFlags = process.env.PROFILE_HARDWARE === 'true' ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
  const chrome = process.env.PROFILE_CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  start(chrome, ['--headless=new','--remote-debugging-port=9240','--no-first-run','--disable-background-networking',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows', ...gpuFlags,
    '--user-data-dir='+path.join(root,'artifacts/render-performance/browser-profile'),'about:blank'], {}, 'browser');
  const browser = await connection((await (await wait('http://127.0.0.1:9240/json/version')).json()).webSocketDebuggerUrl);
  if (process.env.PROFILE_GPU_MEMORY === 'true' && process.platform === 'win32') {
    const gpu = (await browser.call('SystemInfo.getProcessInfo')).processInfo.find(p => p.type === 'GPU');
    if (!gpu || !Number.isInteger(gpu.id)) throw Error('Cannot identify Chrome GPU process');
    start('powershell.exe', ['-NoProfile', '-File', path.join(__dirname, 'sample-editor-gpu.ps1'), String(gpu.id)], {}, 'gpu');
  }
  await wait('http://127.0.0.1:3140/internal/workspace-review');
  const source = JSON.parse(fs.readFileSync(path.join(root,'artifacts/mcp-reference-audit/rendered/verification-campus.build/document.json')));
  const results=[];
  const editor = process.env.PROFILE_PHASE3 === 'true';
  const suite = editor || process.env.PROFILE_PHASE2 === 'true';
  const gpuBuilding = process.env.PROFILE_GPU_BUILDING === 'true';
  const compare = process.env.PROFILE_WALLS || (gpuBuilding ? 'reverse' : undefined);
  const width = suite || compare ? 1920 : 900, height = suite || compare ? 1080 : 620;
  const repeatChairs = process.env.PROFILE_REPEAT_CHAIRS === 'true';
  const cases = compare ? (compare === 'reverse' ? [true,false] : [false,true]).map(walls => ({count:3,instancing:true,walls}))
    : editor && process.env.PROFILE_BATHROOM === 'true' ? [{count:1,bathroom:true,instancing:true}]
    : suite ? [{count:1,bathroom:true,instancing:true},{count:1,instancing:true},{count:3,instancing:true}]
    : process.env.PROFILE_BATHROOM === 'true' ? [{count:1, bathroom:true, instancing:true}] : repeatChairs
    ? [{count:1, instancing:false}, {count:1, instancing:true}]
    : (process.env.PROFILE_FLOORS || '1,3,8').split(',').map(count => ({count:Number(count), instancing:true}));
  try { for(const {count,instancing,bathroom=false,walls=true} of cases) {
    const document=bathroom ? require('./phase1-bathroom.cjs')(source, process.env.PROFILE_PAINT !== 'true', process.env.PROFILE_ORIGINAL_LAYOUT !== 'true') : structuredClone(source);
    if(count===1) document.projectFloorPlan.floors=document.projectFloorPlan.floors.slice(0,1);
    if(count>3){
      const originals=source.projectFloorPlan.floors;
      document.projectFloorPlan.floors=Array.from({length:count},(_,i)=>{
        const suffix='-stress-'+i;
        const f=JSON.parse(JSON.stringify(originals[i%3]).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g,id=>id+suffix));
        f.order=i;f.elevation=i*3.2;f.visible=true;f.state.stairs=[];return f;
      });
      document.sceneConfig.rooms=[];
      document.projectFloorPlan.roof={type:'none',visible:false};
    }
    if (repeatChairs) {
      const { state } = document.projectFloorPlan.floors[0];
      state.furniture = Array.from({length:100}, (_, index) => ({
        id:'bench-chair-' + index, type:'studio_chair_woven', x:(index%10)*.55, z:Math.floor(index/10)*.55,
        scale:1, rotation:0,
      }));
      state.furniture.push({id:'bench-texture',type:'studio_pouf_cloud',x:5.5,z:5.5,scale:1,rotation:0});
      state.lights = [];
      document.projectFloorPlan.roof = {type:'none',visible:false};
    }
    const floor=document.projectFloorPlan.floors[0].id;
    const {browserContextId}=await browser.call('Target.createBrowserContext',{disposeOnDetach:true});
    try {
      const {targetId}=await browser.call('Target.createTarget',{url:'about:blank',browserContextId});
      const {sessionId}=await browser.call('Target.attachToTarget',{targetId,flatten:true});
      const call=(m,p)=>browser.call(m,p,sessionId);
      const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||JSON.stringify(r.exceptionDetails));return r.result.value};
      await call('Page.addScriptToEvaluateOnNewDocument', {source:instrumentation});
      await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await call('Page.navigate',{url:'http://127.0.0.1:3140/internal/workspace-review'});
      let ready=false;for(let i=0;i<200;i++){if(await evaluate('!!window.roomSketchReview')){ready=true;break}await delay(200)}if(!ready)throw Error('Bridge not ready');
      if(!await evaluate('!!window.__renderProfile')) await evaluate(instrumentation);
      const quality=bathroom?'high':repeatChairs?'performance':'balanced';
      await evaluate("localStorage.setItem('roomsketch:scene-quality','"+quality+"'); window.dispatchEvent(new Event('roomsketch:scene-quality-changed'))");
      const loadScene = () => evaluate('window.roomSketchReview.load('+JSON.stringify({document,floor,benchmarkEditor:editor && bathroom,benchmarkDisableWallBatches:!walls,view:bathroom?'eye_level':'exterior',benchmarkLegacy:process.env.PROFILE_LEGACY==='true',benchmarkDisableFurnitureBatches:!instancing})+')');
      await loadScene();
      if (editor && bathroom) {
        await require('./profile-editor-webgpu.cjs')({evaluate, call, delay, output})
        continue
      }
      ready=false;for(let i=0;i<300;i++){if(await evaluate('window.roomSketchReview.ready() && window.roomSketchReview.assets()?.pending===0')){ready=true;break}await delay(200)}if(!ready)throw Error('Scene not ready');
      const assets=await evaluate('window.roomSketchReview.assets()');
      if(assets.fallbacks.length) throw Error('Asset fallback would invalidate the benchmark: '+JSON.stringify(assets));
      await delay(1000);
      if (gpuBuilding) {
        const directory=path.join(output,walls?'batched':'individual');
        fs.mkdirSync(directory,{recursive:true});
        await require('./profile-editor-webgpu.cjs')({evaluate,call,delay,output:directory,building:true});
        continue;
      }
      if(compare){
        await evaluate('window.roomSketchReview.oblique()');
        await delay(3500);
        const fixed=await call('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(output,walls?'batched.png':'individual.png'),Buffer.from(fixed.data,'base64'));
      }
      if (bathroom) {
        const jpg=await evaluate('window.roomSketchReview.capture()');
        if (!jpg) throw Error('Bathroom review camera was not ready');
        fs.writeFileSync(path.join(output,'bathroom.jpg'),Buffer.from(jpg.split(',')[1],'base64'));
      }
      await evaluate('window.__renderProfile.samples=[];window.__renderProfile.measure=true');
      await call('Input.dispatchMouseEvent',{type:'mousePressed',x:450,y:310,button:'right',buttons:2,clickCount:1});
      const begin=Date.now();let moves=0;
      while((Date.now()-begin<5000||moves<20)&&Date.now()-begin<45000){const a=(Date.now()-begin)/700;await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:450+Math.sin(a)*120,y:310+Math.cos(a)*40,button:'right',buttons:2});moves++;await delay(16)}
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:450,y:310,button:'right',buttons:0,clickCount:1});
      await delay(2000);
      const result=await evaluate(`(() => {const p=window.__renderProfile;p.measure=false;const s=p.samples.filter(x=>x.draws>0),times=s.map(x=>x.ms).sort((a,b)=>a-b),tail=s.slice(-5);return {renderer:p.renderer,floors:${count},rendered_frames:s.length,p50_ms:times[Math.floor(times.length*.5)],p95_ms:times[Math.floor(times.length*.95)],average_draws:s.reduce((n,x)=>n+x.draws,0)/(s.length||1),average_instanced_draws:s.reduce((n,x)=>n+x.instanced,0)/(s.length||1),average_offscreen_draws:s.reduce((n,x)=>n+x.offscreen,0)/(s.length||1),steady_offscreen_draws:tail.reduce((n,x)=>n+x.offscreen,0)/(tail.length||1),average_triangles:s.reduce((n,x)=>n+x.triangles,0)/(s.length||1),peak_textures:p.peakTextures,programs:p.programs,point_lights:p.pointLights,spot_lights:p.spotLights,context_losses:p.lost,heap_mb:performance.memory?.usedJSHeapSize/1048576}})()`);
      Object.assign(result,{width,height,quality,bathroom,instancing,walls,input_moves:moves,assets});
      result.models=await evaluate("performance.getEntriesByType('resource').filter(entry=>entry.name.endsWith('.glb')).map(entry=>({file:new URL(entry.name).pathname,bytes:entry.encodedBodySize}))");
      if(!result.rendered_frames)throw Error('No moving frames captured');
      const shot=await call('Page.captureScreenshot',{format:'jpeg',quality:75});
      fs.writeFileSync(path.join(output,bathroom ? 'bathroom-orbit.jpg' : repeatChairs ? ('chairs-' + (instancing?'batched':'individual') + '.jpg') : count+'-floors.jpg'),Buffer.from(shot.data,'base64'));
      if(count===3&&process.env.PROFILE_LEGACY!=='true'){
        const previous=await evaluate('window.__renderProfile.offscreen');
        document.projectFloorPlan.floors[0].state.furniture[0].x+=.1;
        await loadScene();
        let refreshed=false;
        for(let i=0;i<150;i++){await delay(200);if(await evaluate('window.__renderProfile.offscreen>'+previous)){refreshed=true;break}}
        result.shadow_refresh_after_edit=refreshed;
        if(!refreshed)throw Error('Edited scene did not refresh cached shadows');
      }
      if(count===3&&process.env.PROFILE_RECOVERY==='true'){
        await evaluate('window.__oldProfileGL=window.__renderProfile.gl;window.__oldProfileGL.getExtension("WEBGL_lose_context").loseContext()');
        let recovered=false;
        for(let i=0;i<300;i++){await delay(200);if(await evaluate('window.__renderProfile.gl!==window.__oldProfileGL && window.roomSketchReview.ready() && window.roomSketchReview.assets()?.pending===0')){recovered=true;break}}
        result.recovery=await evaluate('({contexts_lost:window.__renderProfile.lost,pixel_ratio:window.__renderProfile.gl.drawingBufferWidth/900,point_lights:window.__renderProfile.latestPointLights})');
        result.recovery.recovered=recovered;
        if(!recovered||result.recovery.point_lights>4||result.recovery.pixel_ratio>1)throw Error('Reduced-cost context recovery failed');
      }
      results.push(result);console.log(JSON.stringify(result));
      fs.writeFileSync(path.join(output,'profile.json'),JSON.stringify({label,build_id:process.env.PROFILE_DEV==='true'?'dev':fs.readFileSync(path.join(root,'.next/BUILD_ID'),'utf8').trim(),cases:results},null,2));
      if(compare && results.length===2) require('./compare-overview.cjs')(output);
    } finally {await browser.call('Target.disposeBrowserContext',{browserContextId})}
  }} finally {await browser.call('Browser.close').catch(()=>{});browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>{children.forEach(c=>c.kill());logs.forEach(fd=>fs.closeSync(fd))});
