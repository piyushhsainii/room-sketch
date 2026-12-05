import type {Camera,Object3D} from 'three';
/** Match the visible, camera-layer-filtered lights used by WebGLRenderer. */
export function sceneLightTopology(scene:Object3D,camera:Camera):string{
 const counts=new Map<string,number>();
 scene.traverseVisible(object=>{
  if(!('isLight' in object)||!object.layers.test(camera.layers))return;
  const key=object.type+':'+object.castShadow;counts.set(key,(counts.get(key)??0)+1);
 });
 return JSON.stringify([...counts].sort(([a],[b])=>a.localeCompare(b)));
}
