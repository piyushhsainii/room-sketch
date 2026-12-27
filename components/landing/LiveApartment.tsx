"use client";

import { useEffect, useRef, useState } from "react";
import { Hand, Minus, Plus, RotateCcw, RotateCw, X } from "lucide-react";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import styles from "./RoomHero.module.css";
import apartment from "./apartment.json";

const base = "/landing/apartment/";
const clamp = T.MathUtils.clamp;

function viewer(canvas: HTMLCanvasElement, ready: () => void, select: (label: string) => void, fail: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-7,7,5.775,-5.775,.1,60);
  const center = new T.Vector3(apartment.width/2,1.16,apartment.depth/2);
  const target = center.clone();
  const sun = new T.DirectionalLight(0xfff2df,2.15);
  sun.position.set(1,11,8);
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});
  sun.shadow.normalBias=.018;
  scene.add(sun,sun.target,new T.HemisphereLight(0xfffaff,0xffe4cb,1.95));
  const marker = new T.Box3Helper(new T.Box3(),0x1c65bb);
  marker.visible=false;
  scene.add(marker);
  let yaw=.628, elevation=.681, pan=false, disposed=false;
  let selected: T.Object3D | undefined;
  const items = new Map<T.Object3D,T.Matrix4>();
  const ray = new T.Raycaster();
  const plane = new T.Plane(new T.Vector3(0,1,0),0);
  const pointer = new T.Vector2();
  let drag: { id:number; x:number; y:number; mode:string; last:T.Vector3 } | undefined;

  function draw(){
    camera.position.setFromSphericalCoords(20,Math.PI/2-elevation,yaw).add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if(selected) marker.box.setFromObject(selected);
    marker.visible=!!selected;
    renderer.render(scene,camera);
  }
  const resize = new ResizeObserver(()=>{
    if (!canvas.clientWidth) return;
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    draw();
  });
  resize.observe(canvas);
  const decoder = new DRACOLoader().setDecoderPath(base);
  let model:T.Group | undefined;
  function release(root:T.Group){
    root.traverse(o=>{
      if(o instanceof T.Mesh){
        o.geometry.dispose();
        for(const m of [o.material].flat()) m.dispose();
      }
    });
  }
  new GLTFLoader().setDRACOLoader(decoder).loadAsync(base+"live.glb").then(({scene:root})=>{
    if(disposed) return release(root);
    model=root;
    root.traverse(o=>{
      if(o instanceof T.Mesh) o.castShadow=o.receiveShadow=true;
      if(o.userData.label) items.set(o,o.matrix.clone());
    });
    scene.add(root);
    draw();
    ready();
  }).catch(()=>{if(!disposed) fail()}).finally(()=>decoder.dispose());

  function pick(e:PointerEvent){
    const r=canvas.getBoundingClientRect();
    pointer.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
    ray.setFromCamera(pointer,camera);
    let hit:T.Object3D|undefined=model && ray.intersectObject(model)[0]?.object;
    while(hit && !items.has(hit)) hit=hit.parent ?? undefined;
    return hit;
  }
  function floor(){
    return ray.ray.intersectPlane(plane,new T.Vector3())!;
  }
  function choose(o?:T.Object3D){
    selected=o;
    select(o?.userData.label ?? "");
  }
  function constrain(o:T.Object3D){
    const start=items.get(o)!.elements;
    const east=start[12]>apartment.partition;
    const bounds=new T.Box3().setFromObject(o);
    const dx=east?apartment.partition:0;
    const maxX=east?apartment.width:apartment.partition;
    const minZ=east?0:.78;
    const maxZ=east?apartment.bedroomDepth:apartment.depth;
    o.position.x+=clamp(0,dx+.08-bounds.min.x,maxX-.08-bounds.max.x);
    o.position.z+=clamp(0,minZ+.08-bounds.min.z,maxZ-.08-bounds.max.z);
  }
  canvas.onpointerdown=e=>{
    if(drag) return;
    const hit=pick(e);
    const moving=pan||e.shiftKey||e.button!==0;
    choose(moving?undefined:hit);
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,mode:moving?"pan":hit?"move":"orbit",last:floor()};
    draw();
  };
  canvas.onpointermove=e=>{
    if(!drag){
      canvas.style.cursor=pan?"grab":pick(e)?"move":"grab";
      return;
    }
    if(e.pointerId!==drag.id) return;
    if(drag.mode==="orbit"){
      yaw-=(e.clientX-drag.x)*.009;
      elevation=clamp(elevation+(e.clientY-drag.y)*.008,.29,1.54);
    }else{
      const rect=canvas.getBoundingClientRect();
      ray.setFromCamera(pointer.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
      const point=floor();
      const delta=point.clone().sub(drag.last);
      if(selected){
        selected.position.add(delta);
        constrain(selected);
        drag.last=point;
      }else{
        target.sub(delta);
        target.x=clamp(target.x,1,9);
        target.z=clamp(target.z,0,7);
      }
    }
    drag.x=e.clientX;
    drag.y=e.clientY;
    draw();
  };
  canvas.onlostpointercapture=()=>{drag=undefined};
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.addEventListener("webglcontextlost",fail);
  return {
    setPan(value:boolean){pan=value;choose();draw()},
    zoom(factor:number){camera.zoom=clamp(camera.zoom*factor,.72,3);draw()},
    rotate(){
      if(selected){selected.rotation.y+=Math.PI/4;constrain(selected)}
      else yaw+=Math.PI/4;
      draw();
    },
    reset(){
      pan=false;
      choose();
      items.forEach((matrix,o)=>matrix.decompose(o.position,o.quaternion,o.scale));
      target.copy(center);
      camera.zoom=1;
      yaw=.628;
      elevation=.681;
      draw();
    },
    dispose(){
      disposed=true;
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost",fail);
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=canvas.oncontextmenu=null;
      if(model) release(model);
      marker.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    }
  };
}

export default function LiveApartment({close}:{close:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const api=useRef<ReturnType<typeof viewer>|null>(null);
  const [status,setStatus]=useState("Loading 3D apartment…");
  const [pan,setPan]=useState(false);
  const [label,setLabel]=useState("");
  useEffect(()=>{
    const fail=()=>setStatus("3D unavailable. Close to return to the preview.");
    try{api.current=viewer(canvas.current!,()=>setStatus(""),setLabel,fail)}
    catch{fail()}
    return ()=>api.current?.dispose();
  },[]);
  return <div onKeyDown={e=>{if(e.key==="Escape")close()}}>
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.live} aria-label="Interactive apartment. Drag furniture to move it or drag the floor to orbit."/>
    </div>
    <div className={styles.tools}>
      <button aria-label="Pan" title="Pan" aria-pressed={pan} onClick={()=>{api.current?.setPan(!pan);setPan(!pan)}}><Hand/></button>
      <button aria-label="Rotate" title={label?"Rotate "+label:"Rotate apartment"} onClick={()=>api.current?.rotate()}><RotateCw/></button>
      <button aria-label="Zoom out" onClick={()=>api.current?.zoom(.8)}><Minus/></button>
      <button aria-label="Zoom in" onClick={()=>api.current?.zoom(1.25)}><Plus/></button>
      <button aria-label="Reset apartment" title="Reset apartment" onClick={()=>{setPan(false);api.current?.reset()}}><RotateCcw/></button>
      <button aria-label="Close 3D explorer" title="Close 3D explorer" onClick={close}><X/></button>
    </div>
    <p className={styles.hint} aria-live="polite">{status || (pan?"Drag to pan · Tap the hand to orbit":label?label+" selected · Drag to move or tap ↻ to rotate":"Drag furniture to move · Drag the floor to orbit")}</p>
  </div>
}
