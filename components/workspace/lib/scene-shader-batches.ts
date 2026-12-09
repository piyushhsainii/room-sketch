import {Group,type Object3D} from 'three';
/** Compile remaining fixtures/sky without revisiting the building or reparenting live objects. */
export function sceneShaderBatches(scene:Object3D,prepared:ReadonlySet<Object3D>,limit=12):Group[]{
 const batches:Group[]=[];let batch=new Group();
 function visit(object:Object3D){
  if(prepared.has(object))return;
  if('material' in object){
   batch.add(object.clone(false));
   if(batch.children.length>=limit){batches.push(batch);batch=new Group();}
  }
  object.children.forEach(visit);
 }
 visit(scene);if(batch.children.length)batches.push(batch);return batches;
}
