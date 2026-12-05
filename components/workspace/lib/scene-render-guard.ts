import type {Object3D,Scene,WebGLRenderer} from 'three';
import type {SceneWorkQueue} from './scene-work-queue';
import {sceneLightTopology} from './scene-light-topology';
import {sceneShaderBatches} from './scene-shader-batches';
/** Guard the actual draw, after all React roots have committed their lights. */
export function installSceneRenderGuard(gl:WebGLRenderer,scene:Scene,resources:{queue:SceneWorkQueue;groups:Set<Object3D>;warm:(group:Object3D)=>Promise<void>}){
 const original=gl.render,topologyKey={};let prepared:string|null=null;let stop:(()=>void)|undefined;
 gl.render=(world,view)=>{
  if(world===scene&&!gl.getContext().isContextLost()){
   const topology=sceneLightTopology(world,view);
   if(topology!==prepared){
    stop?.();stop=resources.queue.enqueue(topologyKey,async()=>{
     const committed=sceneLightTopology(scene,view);
     for(const group of resources.groups)await resources.warm(group);
     for(const shell of sceneShaderBatches(scene,resources.groups))await resources.warm(shell);
     if(committed===sceneLightTopology(scene,view))prepared=committed;
    });
    return;
   }
  }
  original.call(gl,world,view);
 };
 return ()=>{stop?.();gl.render=original};
}
