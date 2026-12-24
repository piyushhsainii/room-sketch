import {Scene,Group,PerspectiveCamera,PointLight,MeshDepthMaterial,Object3D} from 'three'
import {installSceneRenderGuard} from '../lib/scene-render-guard'

test('repeated draw attempts share one preparation job and auxiliary passes do not restart it',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();scene.add(new PointLight())
 const draw=jest.fn(),context={isContextLost:()=>false};let target:object|null=null
 const gl={render:draw,getContext:()=>context,getRenderTarget:()=>target} as any
 let job:(()=>Promise<void>)|undefined
 const queue={enqueue:jest.fn((_key:object,run:()=>Promise<void>)=>{job=run;return jest.fn()})} as any
 const warm=jest.fn(async(_group:Object3D)=>{})
 const beforeDraw=jest.fn()
 const cleanup=installSceneRenderGuard(gl,scene,{queue,groups:new Set([new Group()]),warm,beforeDraw})
 gl.render(scene,camera);gl.render(scene,camera);gl.render(scene,camera)
 expect(queue.enqueue).toHaveBeenCalledTimes(1);expect(draw).not.toHaveBeenCalled()
 scene.overrideMaterial=new MeshDepthMaterial();gl.render(scene,camera)
 scene.overrideMaterial=null;target={};gl.render(scene,camera);target=null
 expect(draw).toHaveBeenCalledTimes(2);expect(queue.enqueue).toHaveBeenCalledTimes(1)
 expect(beforeDraw).not.toHaveBeenCalled()
 await job!();gl.render(scene,camera);expect(draw).toHaveBeenCalledTimes(3)
 // Power changes update uniforms without starting another preparation cycle.
 const fixture=scene.children.find(object=>object instanceof PointLight) as PointLight
 fixture.intensity=0;gl.render(scene,camera)
 fixture.intensity=2;gl.render(scene,camera)
 expect(queue.enqueue).toHaveBeenCalledTimes(1)
 expect(draw).toHaveBeenCalledTimes(5)
 expect(beforeDraw).toHaveBeenCalledTimes(3)
 target={texture:{name:'RoomSketch.Beauty'}}
 gl.render(scene,camera)
 expect(beforeDraw).toHaveBeenCalledTimes(4)
 scene.add(new PointLight());gl.render(scene,camera);expect(queue.enqueue).toHaveBeenCalledTimes(2)
 cleanup();expect(gl.render).toBe(draw)
})

