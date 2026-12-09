import {Group,Mesh,BoxGeometry,MeshStandardMaterial} from 'three';
import {sceneShaderBatches} from '../lib/scene-shader-batches';
test('shell compilation is bounded, excludes prepared subtrees and preserves live scene ownership',()=>{
 const scene=new Group(),prepared=new Group(),material=new MeshStandardMaterial(),geometry=new BoxGeometry();
 prepared.add(new Mesh(geometry,material));scene.add(prepared);
 const fixtures=Array.from({length:29},()=>new Mesh(geometry,material));fixtures.forEach(mesh=>scene.add(mesh));
 const batches=sceneShaderBatches(scene,new Set([prepared]),12);
 expect(batches.map(batch=>batch.children.length)).toEqual([12,12,5]);
 expect(fixtures.every(mesh=>mesh.parent===scene)).toBe(true);expect(scene.children).toHaveLength(30);
 expect(batches[0].children[0]).not.toBe(fixtures[0]);
 expect((batches[0].children[0] as Mesh).material).toBe(material);
 expect((batches[0].children[0] as Mesh).geometry).toBe(geometry);
 geometry.dispose();material.dispose();
});
