// Local, isolated Three.js backend comparison. No dashboard or project access.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const root = path.resolve(__dirname, '..')
const sources = new Map()
for (const name of ['three.core.js','three.webgpu.js','three.tsl.js']) {
  const source = fs.readFileSync(path.join(root,'node_modules/three/build',name),'utf8')
  sources.set('/'+name,source)
  for (const match of source.matchAll(/from ['"](\.\.\/[^'"]+\.js)['"]/g)) {
    const file = path.resolve(root,'node_modules/three/build',match[1])
    sources.set(new URL(match[1],'http://localhost/').pathname,fs.readFileSync(file,'utf8'))
  }
}
for (const file of ['geometries/RoundedBoxGeometry.js','utils/BufferGeometryUtils.js']) {
  sources.set('/'+file,fs.readFileSync(path.join(root,'node_modules/three/examples/jsm',file),'utf8'))
}
for (const file of ['lib/bath-shell','lib/reference-furniture','lib/reference-furniture-info','lib/static-furniture-template','texture/subway-maps','texture/subway-catalog']) {
  const source = fs.readFileSync(path.join(root,'components/workspace',file+'.ts'),'utf8')
  sources.set('/'+path.basename(file),ts.transpileModule(source,{
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
  }).outputText)
}
const html = `<!doctype html><meta charset="utf-8"><title>RoomSketch backend comparison</title>
<style>body{font:16px system-ui;background:#171919;color:white}canvas{width:min(94vw,800px);display:block}</style>
<script type="importmap">{"imports":{"three":"/three.webgpu.js","three/webgpu":"/three.webgpu.js","three/examples/jsm/":"/"}}</script>
<main>Preparing the same bath mesh on both backends…</main>
<script type="module">
import * as T from 'three'
import {positionWorld, smoothstep, float, vec3} from './three.tsl.js'
import {bathShell,bathTowel} from './bath-shell'
import {referenceFurnitureTemplate} from './reference-furniture'
import {subwayMaps} from './subway-maps'
const main=document.querySelector('main')
const scene = new T.Scene()
const camera = new T.PerspectiveCamera(42,1.6,.03,20)
camera.position.set(.7,1.55,3.25)
camera.lookAt(-.38,.86,0)
function furnish(type,x,z) {
  const model=referenceFurnitureTemplate(type).clone()
  model.rotation.y=0
  model.position.set(x,0,z)
  scene.add(model)
}
furnish('commode',-1.47,-.24)
furnish('plant',1.46,-.14)
furnish('mirror',-.34,-.39)
const maps=subwayMaps({glaze:'emerald',finish:'gloss',width:200,bond:'staggered'},12,7,0,0)
function mesh(geometry,material) {
  const object=new T.Mesh(geometry,material)
  scene.add(object)
  return object
}
mesh(new T.PlaneGeometry(4.8,2.8),new T.MeshStandardMaterial({...maps,roughness:1})).position.set(0,1.4,-.65)
scene.background=new T.Color(0xe9e3dc)
const floor=mesh(new T.PlaneGeometry(6,6),new T.MeshStandardMaterial({color:0xcfc8bf}))
floor.rotation.x=-Math.PI/2
const porcelain=new T.MeshStandardNodeMaterial({roughness:.19})
// TSL prototype of a height-dependent, warm floor reflection on porcelain.
porcelain.emissiveNode=vec3(.085,.068,.05).mul(float(1).sub(smoothstep(0,.56,positionWorld.y)))
mesh(bathShell(),porcelain)
mesh(bathTowel(),new T.MeshStandardMaterial({color:0xc2b49b,side:T.DoubleSide}))
scene.add(new T.HemisphereLight(0xfffaff,0xb69d82,1.45))
const sun = new T.DirectionalLight(0xffefd8,2.3)
sun.position.set(3,4,2)
scene.add(sun)
main.replaceChildren()
for(const forceWebGL of [false,true]){
  const label=document.createElement('p')
  main.append(label)
  try{
    const renderer=new T.WebGPURenderer({forceWebGL,antialias:true})
    await renderer.init()
    renderer.setSize(800,500)
    renderer.toneMapping=T.ACESFilmicToneMapping
    main.append(renderer.domElement)
    scene.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    await renderer.compileAsync(scene,camera)
    renderer.render(scene,camera)
    await new Promise(requestAnimationFrame)
    renderer.render(scene,camera)
    const backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'
    label.textContent=(forceWebGL?'Forced fallback':'Automatic')+' · '+backend
    window.addEventListener('pagehide',()=>renderer.dispose(),{once:true})
  }catch(error){ label.textContent=String(error) }
}
document.title='Completed backend comparison'
</script>`
http.createServer((request,response)=>{
  const url=request.url
  if(url!=='/'&&!sources.has(url)){ response.writeHead(404).end(); return }
  response.setHeader('Content-Type',url==='/'?'text/html':'text/javascript')
  response.end(url==='/'?html:sources.get(url))
}).listen(3188,'127.0.0.1',()=>console.log('http://127.0.0.1:3188/'))
