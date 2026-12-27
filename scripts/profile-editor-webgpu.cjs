// Run inside the profiler's disposable browser context, never a saved project.
// The fixed pointer coordinates correspond to the 1920x1080 bathroom fixture.
const fs = require('node:fs')
const path = require('node:path')
module.exports = async function profileEditor({evaluate, call, delay, output, building=false}) {
    for (let i = 0; i < 200; i++) {
        if (await evaluate("!!document.querySelector('[data-scene-rendered=true][data-scene-preparing=false]')")) break
        await delay(250)
    }
    await delay(building ? 1000 : 12000)
    if (process.env.PROFILE_CINEMATIC === 'true') {
        const waitFor = async (expression, seconds=45) => {
            for (let i=0;i<seconds*2;i++) {
                if (await evaluate(expression)) return
                await delay(500)
            }
            throw Error('Cinematic editor timed out: '+await evaluate('document.body.innerText.slice(0,600)'))
        }
        await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Display'||b.ariaLabel==='Display')?.click()`)
        const button = "document.querySelector('button[aria-describedby$=\"-photorealistic-hint\"]')"
        await waitFor(button+" && !"+button+".disabled")
        await evaluate(button+'.click()')
        const choice = "Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes('Cinematic ·'))?.querySelector('input')"
        await waitFor('!!'+choice)
        await evaluate(choice+'.click()')
        const fast = process.env.PROFILE_DENOISE === 'true'
        const target = fast ? 128 : 384
        if (fast) {
            const toggle = "Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes('Fast denoise'))?.querySelector('input')"
            await waitFor('!!'+toggle)
            await evaluate(toggle+'.click()')
        }
        const progress = "document.querySelector('progress[aria-label=\"Path tracing sample progress\"]')"
        const start = Date.now()
        const milestones = []
        const smoke = process.env.PROFILE_CINEMATIC_SMOKE === 'true'
        for (const sample of smoke ? [1,4] : fast ? [1,4,48,128] : [1,4,48,192,384]) {
            await waitFor(progress+'?.max==='+target+' && '+progress+'?.value>='+sample,900)
            milestones.push({sample,seconds:(Date.now()-start)/1000})
            console.log('Cinematic', milestones.at(-1))
            fs.writeFileSync(path.join(output,'cinematic.json'),JSON.stringify(milestones))
            if (sample===4 || sample===target) {
                const png = await evaluate(`Array.from(document.querySelectorAll('canvas')).find(c=>c.width===1920 && c.style.visibility==='visible')?.toDataURL('image/png')`)
                if (!png) throw Error('Missing cinematic canvas')
                fs.writeFileSync(path.join(output,'trace-'+sample+'.png'),Buffer.from(png.split(',')[1],'base64'))
            }
        }
        if (smoke) {
            await evaluate(`window.tracedCanvas=Array.from(document.querySelectorAll('canvas')).find(c=>c.width===1920 && c.style.visibility==='visible')`)
            await evaluate(choice+'.click()')
            await waitFor(progress+'?.max===192 && '+progress+'?.value>=1 && window.tracedCanvas.isConnected && window.tracedCanvas.width===1080',180)
            console.log('Reused cinematic canvas for standard tracing')
        }
        return
    }
    await evaluate("(() => {\n  const request = GPUAdapter.prototype.requestDevice;\n  GPUAdapter.prototype.requestDevice = async function (...args) {\n    const device = await request.apply(this,args);\n    Object.defineProperty(device,'lost',{value:new Promise(resolve=>{window.loseReviewDevice=()=>resolve({reason:'unknown',message:'Simulated device loss'})})});\n    return device;\n  };\n  const create = URL.createObjectURL;\n  URL.createObjectURL = function(blob) { if(blob.type==='image/png') window.capturedPng=blob.size; return create.call(this,blob); };\n  const click = HTMLAnchorElement.prototype.click;\n  HTMLAnchorElement.prototype.click = function() { if(this.download!=='roomsketch-webgpu.png') click.call(this); };\n})()");
    const click = label => evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==="+JSON.stringify(label)+")?.click()");
    const until = async expression => { for(let i=0;i<100;i++){if(await evaluate(expression))return;await delay(250)}throw Error('Timed out: '+expression); };

    await evaluate("document.querySelector('[aria-label=\"Select\"]')?.click()")
    await delay(500)
    await click('WebGPU editor');
    await until("document.body.innerText.includes('Save PNG')")
    console.log(await evaluate('document.body.innerText.slice(0,350)'))
    async function shot(name){const r=await call('Page.captureScreenshot',{format:'jpeg',quality:90});fs.writeFileSync(path.join(output,name+'.jpg'),Buffer.from(r.data,'base64'))}

    await evaluate("window.times=[];window.passes=0;window.frames=0;const enc=GPUCommandEncoder.prototype.beginRenderPass;GPUCommandEncoder.prototype.beginRenderPass=function(...a){window.passes++;return enc.apply(this,a)};const ctx=GPUCanvasContext.prototype.getCurrentTexture;GPUCanvasContext.prototype.getCurrentTexture=function(){window.frames++;window.times.push(performance.now());return ctx.call(this)}")
    await delay(3500)
    async function stats(label){
      const r=await evaluate("(()=>{const t=times.slice(1).map((v,i)=>v-times[i]).filter(x=>x>1).sort((a,b)=>a-b);const r={frames,passes,median:t[Math.floor(t.length/2)],p95:t[Math.floor(t.length*.95)]};times=[];passes=frames=0;return r})()")
      console.log(label,r)
      fs.writeFileSync(path.join(output,label+'.json'),JSON.stringify(r))
    }
    await stats('warm')
    await delay(5000)
    await stats('steady')
    await shot('on')
    let moved
    if (!building) {
        await evaluate("document.querySelector('[aria-label=\"WebGPU editor\"] input')?.click()")
        await delay(1500)
        await stats('ao-off');await shot('off')
        async function mouse(type,x,y,buttons=0){await call('Input.dispatchMouseEvent',{type,x,y,buttons,button:'left',clickCount:1})}
        await mouse('mousePressed',1220,530,1)
        await mouse('mouseReleased',1220,530)
        await delay(1200)
        await click('Move')
        await delay(1200)
        await shot('move')
        await mouse('mouseMoved',1276,584)
        await delay(400);await mouse('mousePressed',1276,584,1)
        for(let i=1;i<=8;i++){await mouse('mouseMoved',1276-i*8,584,1);await delay(90)}
        await mouse('mouseReleased',1212,584)
        await delay(1200)
        await stats('editing');await shot('edited')
        moved = await evaluate("document.querySelector('[aria-label=\"Object properties\"] input')?.value")
        if (!moved || Number(moved) >= 4.48) throw Error("Tub drag did not move the object")
        await evaluate("document.querySelector('[aria-label=\"WebGPU editor\"] input')?.click()")
        await delay(1000)
        await click('Save PNG');

        await until("window.capturedPng>10000")
        console.log('png',await evaluate('window.capturedPng'))
        await evaluate('window.loseReviewDevice()')
        await delay(500)
        await click('Retry WebGPU')
        await until("document.body.innerText.includes('Save PNG')")
        console.log('recovery',await evaluate('document.body.innerText.slice(0,300)'))
        await shot('retry')
        await stats('reset')
    }
    if (building) await evaluate(`window.submittedDraws=0
        window.originalDraws={}
        for(const method of ['draw','drawIndexed']){
            const original=GPURenderPassEncoder.prototype[method]
            originalDraws[method]=original
            GPURenderPassEncoder.prototype[method]=function(...args){submittedDraws++;return original.apply(this,args)}
        }`)
    if (process.env.PROFILE_GPU_PASSES === 'true') {
        await evaluate('('+installPassTimer.toString()+')()')
    }
    async function orbit(){
        await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'right',x:480,y:340,buttons:2,clickCount:1})
        for(let i=0;i<140;i++){
            await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'right',x:480+Math.round(90*Math.sin(i/18)),y:340+Math.round(35*Math.cos(i/16)),buttons:2})
            await delay(20)
        }
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'right',x:570,y:320,buttons:0,clickCount:1})
    }
    await orbit()
    if (building) {
        const summary=await evaluate('({frames,submittedDraws,perFrame:submittedDraws/frames})')
        if(!summary.frames || !summary.submittedDraws) throw Error('No building draws recorded')
        fs.writeFileSync(path.join(output,'draws.json'),JSON.stringify(summary))
        console.log('Building',summary)
    }
    await stats('orbit')
    if (process.env.PROFILE_GPU_PASSES === 'true') {
        const passes = await evaluate('window.finishPassTimer()')
        fs.writeFileSync(path.join(output,'gpu-passes.json'),JSON.stringify(passes,null,2))
        console.log('GPU pass median ms',passes.medians)
    }
    if (building) {
        await evaluate('void Object.assign(GPURenderPassEncoder.prototype,originalDraws)')
        for (let run=1;run<=Number(process.env.PROFILE_EXTRA_ORBITS || 0);run++){
            await delay(1500)
            await evaluate('times=[];passes=frames=submittedDraws=0')
            await orbit()
            await stats('repeat-'+run)
        }
        return
    }
    if (moved !== await evaluate("document.querySelector('[aria-label=\"Object properties\"] input')?.value")) throw Error("Retry lost the edit")
    await click('Use WebGL')
    await evaluate('GPUAdapter.prototype.requestDevice=async()=>{throw new Error("Test adapter unavailable")}');
    await click('WebGPU editor');
    await until('document.body.innerText.includes("A WebGPU adapter could not be initialized") || document.body.innerText.includes("Test adapter unavailable")');
    await click('Use WebGL');
    console.log('WebGL editor survived unavailable WebGPU adapter');
    if (process.env.PROFILE_GPU_MEMORY === 'true' && process.platform === 'win32') {
        const summary = require('./summarize-gpu-memory.cjs')(output)
        fs.writeFileSync(path.join(output,'gpu-memory.json'), JSON.stringify(summary,null,2))
    }
}

// Injected into the isolated benchmark browser only. Sample one in ten
// frames, then read the timestamp buffer once, after the orbit has ended.
function installPassTimer() {
    const original = GPUDevice.prototype.createCommandEncoder
    let device, queries, count = 0
    const frames = {}
    GPUDevice.prototype.createCommandEncoder = function(...args) {
        const encoder = original.apply(this,args)
        if (!this.features.has('timestamp-query') || window.frames % 10 !== 0 || count >= 2048) return encoder
        device = this
        queries ??= device.createQuerySet({type:'timestamp',count:2048})
        const begin = encoder.beginRenderPass
        encoder.beginRenderPass = function(desc) {
            if (desc.timestampWrites || count >= 2048) return begin.call(this,desc)
            const indices = frames[window.frames] ??= []
            indices.push(count)
            const timestampWrites = {querySet:queries,beginningOfPassWriteIndex:count++,endOfPassWriteIndex:count++}
            return begin.call(this,{...desc,timestampWrites})
        }
        return encoder
    }
    window.finishPassTimer = async () => {
        GPUDevice.prototype.createCommandEncoder = original
        if (!count) return {medians:[],reason:'No timestamp samples'}
        const size = count * 8
        const result = device.createBuffer({size,usage:GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC})
        const read = device.createBuffer({size,usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ})
        const encoder = device.createCommandEncoder()
        encoder.resolveQuerySet(queries,0,count,result,0)
        encoder.copyBufferToBuffer(result,0,read,0,size)
        device.queue.submit([encoder.finish()])
        await read.mapAsync(GPUMapMode.READ)
        const times = new BigUint64Array(read.getMappedRange())
        const samples = Object.values(frames).slice(1,-1).map(indices=>indices.map(i=>Number(times[i+1]-times[i])/1e6))
        read.unmap()
        read.destroy()
        result.destroy()
        queries.destroy()
        const medians = (samples[0] || []).map((_,i)=>{
            const column = samples.filter(row=>row.length===samples[0].length).map(row=>row[i]).sort((a,b)=>a-b)
            return column[Math.floor(column.length/2)]
        })
        return {medians,samples}
    }
}
