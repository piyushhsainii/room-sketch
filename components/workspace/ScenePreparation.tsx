'use client';
import {createContext,Suspense,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useThree} from '@react-three/fiber';
import type {Camera,Group,Object3D,Scene,Texture,Mesh} from 'three';
import {installSceneRenderGuard} from './lib/scene-render-guard';
import {sceneShaderBatches} from './lib/scene-shader-batches';
import {FixtureContainmentRuntime} from './lib/lights/containment-shader';
import {SceneWorkQueue,scheduleSceneFrame,type SceneWorkProgress} from './lib/scene-work-queue';
const Preparation=createContext<{queue:SceneWorkQueue;warm:(group:Object3D,obsolete?:()=>boolean)=>Promise<void>;groups:Set<Object3D>;reportError:(error:unknown)=>void;isBusy:()=>boolean}|null>(null);
export function ScenePreparation({children,onProgress,onError,assets,loaded,revision,frameLoop='demand',suspended=false,prewarmShaders=true}:{children:ReactNode;onProgress:(state:SceneWorkProgress)=>void;onError?:(error:unknown)=>void;assets:boolean;loaded:number;revision:unknown;frameLoop?:"always"|"demand";suspended?:boolean;prewarmShaders?:boolean}){
 const gl=useThree(state=>state.gl);const scene=useThree(state=>state.scene);const camera=useThree(state=>state.camera);
 // Canvas reconfiguration after a resize can reset frameloop to 'never'.
 // Subscribe here so the committed preparation controller restores it.
 useThree(state=>state.frameloop);
 const viewport=useThree(state=>state.size);
 const setFrameloop=useThree(state=>state.setFrameloop);const invalidate=useThree(state=>state.invalidate);const get=useThree(state=>state.get);
 const failure=useRef(onError);
 useLayoutEffect(()=>{failure.current=onError;},[onError]);
 const assetState=useRef(assets);const report=useRef(onProgress);const last=useRef<SceneWorkProgress>({busy:false,completed:0,pending:0});
 useLayoutEffect(()=>{assetState.current=assets;report.current=onProgress;},[assets,onProgress]);
 const runtime=useMemo(()=>{
  const lifecycle={cancelled:false};
  const containment=new FixtureContainmentRuntime();
  // eslint-disable-next-line react-hooks/refs -- Constructor stores the callback; it runs after scene commits, never during render.
  const queue=new SceneWorkQueue(progress=>{
   last.current=progress;
   if(progress.busy&&get().frameloop!=='never')setFrameloop('never');
   report.current({...progress,busy:progress.busy||assetState.current});
  // eslint-disable-next-line react-hooks/refs -- Queue stores this callback for later async failures.
  },error=>failure.current?.(error));
  const uploaded=new WeakMap<Texture,number>();const reflected=new WeakSet<object>();
  const yieldFrame=()=>new Promise<void>(resolve=>scheduleSceneFrame(resolve));
  return {queue,beforeDraw:(root:Object3D,view:Camera)=>{containment.prepare(root);containment.sync(root,view);},reportError:(error:unknown)=>failure.current?.(error),resume:()=>{lifecycle.cancelled=false;queue.resume();},dispose:()=>{lifecycle.cancelled=true;queue.dispose();},isBusy:()=>last.current.busy||assetState.current,groups:new Set<Object3D>(),warm:async(group:Object3D,obsolete:()=>boolean=()=>false)=>{
   const cancelled=()=>lifecycle.cancelled||obsolete();
   if(cancelled()||!prewarmShaders)return;
   if(gl.getContext().isContextLost())throw new Error('WebGL context lost');
   // Compile this batch against the complete light setup, not the entire building.
   // Keep readiness tied to program objects: Three's compileAsync polls mutable
   // material properties, which can disappear when an asset replaces its material.
   containment.prepare(group);
   gl.compile(group as unknown as Scene,camera,scene);
   // Three defers uniform reflection and texture upload until the first draw.
   // Doing all of that together can still stall even after compileAsync resolves.
   const context=gl.getContext();const parallel=context.getExtension('KHR_parallel_shader_compile');
   for(const program of [...gl.info.programs??[]]){
    if(reflected.has(program))continue;await yieldFrame();
    if(parallel){
     while(!cancelled()&&gl.info.programs?.includes(program)&&!context.isContextLost()&&!context.getProgramParameter(program.program as WebGLProgram,parallel.COMPLETION_STATUS_KHR))await yieldFrame();
    }
    if(cancelled())return;
    if(context.isContextLost())throw new Error('WebGL context lost');
    if(!gl.info.programs?.includes(program))continue;
    program.getUniforms();program.getAttributes();reflected.add(program);
   }
   const textures=new Set<Texture>();
   const collect=(value:unknown)=>{if(value&&typeof value==='object'&&'isTexture' in value)textures.add(value as Texture)};
   group.traverse(object=>{
    if(!('material' in object))return;
    for(const material of [(object as Mesh).material].flat()){
     if(!material)continue;Object.values(material).forEach(collect);
     if('uniforms' in material)Object.values(material.uniforms as Record<string,{value:unknown}>).forEach(uniform=>collect(uniform.value));
    }
   });
   for(const texture of textures){
    if(texture.isRenderTargetTexture||!texture.image||uploaded.get(texture)===texture.version)continue;
    await yieldFrame();if(cancelled())return;
   if(gl.getContext().isContextLost())throw new Error('WebGL context lost');
    gl.initTexture(texture);uploaded.set(texture,texture.version);
   }
  }};
 },[gl,scene,camera,setFrameloop,get,prewarmShaders]);
 useLayoutEffect(()=>{
  if(assets){if(get().frameloop!=='never')setFrameloop('never');report.current({...last.current,busy:true});return;}
  if(!prewarmShaders){report.current({...last.current,busy:last.current.busy});invalidate();return;}
  // Texture completion can introduce new shader variants. Warm them a group at a time.
  let obsolete=false;
  const cancelled=()=>obsolete;
  const cancel=[...runtime.groups].map(group=>runtime.queue.enqueue(group,()=>runtime.warm(group,cancelled)));
  // Fixtures and sky need bounded preparation too; compiling the whole scene here
  // would reintroduce a single long task after the building finished.
  for(const batch of sceneShaderBatches(scene,runtime.groups))cancel.push(runtime.queue.enqueue(batch,()=>runtime.warm(batch,cancelled)));
  if(!cancel.length)report.current({...last.current,busy:last.current.busy});
  invalidate();return ()=>{obsolete=true;cancel.forEach(stop=>stop());};
 },[assets,loaded,revision,runtime,setFrameloop,invalidate,scene,get,prewarmShaders]);

 useLayoutEffect(()=>installSceneRenderGuard(gl,scene,runtime,prewarmShaders),[gl,scene,runtime,prewarmShaders]);
 useLayoutEffect(()=>{runtime.resume();return ()=>runtime.dispose();},[runtime]);
 // The outer Canvas always configures 'never'. Only committed scene state may
 // restart drawing; an outer React update must not race the preparation queue.
 useLayoutEffect(()=>{
  const desired=assets||last.current.busy||suspended?'never':frameLoop;
  if(get().frameloop!==desired)setFrameloop(desired);
  if(desired!=='never'&&viewport.width>0&&viewport.height>0)invalidate();
 });
 return <Preparation.Provider value={runtime}>{children}</Preparation.Provider>;
}
/** Stage newly mounted geometry; subsequent edits use normal React commits. */
export function SceneBatch({children}:{children:ReactNode}){
 const runtime=useContext(Preparation);const key=useMemo(()=>({}),[]);const group=useRef<Group>(null);
 const [prepared,setPrepared]=useState(false);
 const [committed,setCommitted]=useState<{node:ReactNode;complete:()=>void}|null>(null);
 const latestChildren=useRef(children);
 useLayoutEffect(()=>{latestChildren.current=children;},[children]);
 useLayoutEffect(()=>{
  if(!runtime||prepared)return;
  let finish:(()=>void)|undefined;
  const cancel=runtime.queue.enqueue(key,()=>new Promise<void>(complete=>{
   finish=complete;setCommitted({node:latestChildren.current,complete});
  }));
  // Suspense can detach a batch before its committed effect runs. Release that
  // queued job here as well so later floors and furniture are not held forever.
  return ()=>{cancel();finish?.();};
 },[key,runtime,prepared]);
 useLayoutEffect(()=>{
  if(!runtime||!group.current)return;const current=group.current;runtime.groups.add(current);
  return ()=>{runtime.groups.delete(current);};
 },[runtime]);
 useEffect(()=>{
  if(!committed||!runtime||!group.current)return;
  let active=true;
  // Give React/Three a paint opportunity before starting the shader batch.
  const cancelFrame=scheduleSceneFrame(()=>{void runtime.warm(group.current!,()=>!active).catch(error=>{if(active)runtime.reportError(error);}).finally(()=>{if(active){setPrepared(true);committed.complete();}});});
  return ()=>{active=false;cancelFrame();committed.complete();};
 },[committed,runtime]);
 if(!runtime)return <>{children}</>;
 // Once mounted, normal edits commit directly. Requeueing every new React
 // element would stop drawing the entire building on every slider change.
 return <group ref={group}><Suspense fallback={null}>{prepared?children:committed?.node}</Suspense></group>;
}

const neverPreparing=()=>false;
export function useScenePreparing(){return useContext(Preparation)?.isBusy??neverPreparing;}

