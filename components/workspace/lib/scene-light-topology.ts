import type {Camera,Object3D,Scene} from 'three';
/** Match the visible, camera-layer-filtered lights used by WebGLRenderer. */
export function sceneLightTopology(scene:Object3D,camera:Camera):string{
 const counts=new Map<string,number>();
 scene.traverseVisible(object=>{
  if(!('isLight' in object)||!object.layers.test(camera.layers))return;
  const key=object.type+':'+object.castShadow;counts.set(key,(counts.get(key)??0)+1);
 });
 const world=scene as Scene,fog=world.fog,environment=world.environment;
 const image:unknown=Array.isArray(environment?.image)?environment.image[0]:environment?.image;
 const height=image&&typeof image==='object'&&'height' in image&&typeof image.height==='number'?image.height:null;
 return JSON.stringify({lights:[...counts].sort(([a],[b])=>a.localeCompare(b)),fog:fog?('isFogExp2' in fog?'exp2':'linear'):null,
  environment:environment?{mapping:environment.mapping,height}:null});
}
