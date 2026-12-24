import type {Camera,Object3D,Scene,WebGLRenderer} from 'three';
import type {SceneWorkQueue} from './scene-work-queue';
import {sceneLightTopology} from './scene-light-topology';
import {sceneShaderBatches} from './scene-shader-batches';
/** Guard the main draw after all roots commit. Auxiliary depth/reflection passes
 * must not replace its readiness or endlessly restart preparation. */
export function installSceneRenderGuard(gl:WebGLRenderer,scene:Scene,resources:{queue:SceneWorkQueue;groups:Set<Object3D>;warm:(group:Object3D,obsolete?:()=>boolean)=>Promise<void>;beforeDraw?:(world:Object3D,camera:Camera)=>void},prepareTopology=true){
 const original=gl.render,topologyKey={};let prepared:string|null=null,pending=false,disposed=false;let stop:(()=>void)|undefined;
 gl.render=(world,view)=>{
  const target=gl.getRenderTarget?.();
  const primary=world===scene&&!scene.overrideMaterial&&(!target||target.texture?.name==='RoomSketch.Beauty');
  if(prepareTopology&&primary&&!gl.getContext().isContextLost()){
   const topology=sceneLightTopology(world,view);
   if(topology!==prepared){
    if(!pending){
     pending=true;
     stop=resources.queue.enqueue(topologyKey,async()=>{
      try{
       const committed=sceneLightTopology(scene,view);
       const cancelled=()=>disposed;
       for(const group of resources.groups){if(disposed)return;await resources.warm(group,cancelled);}
       for(const shell of sceneShaderBatches(scene,resources.groups)){if(disposed)return;await resources.warm(shell,cancelled);}
       if(!disposed&&committed===sceneLightTopology(scene,view))prepared=committed;
      }finally{pending=false;}
     });
    }
    return;
   }
  }
  if(primary)resources.beforeDraw?.(world,view);
  original.call(gl,world,view);
 };
 return ()=>{disposed=true;stop?.();gl.render=original};
}
