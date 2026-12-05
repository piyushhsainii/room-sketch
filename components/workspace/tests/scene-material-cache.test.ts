import {MeshStandardMaterial} from 'three';
import {acquireSceneMaterial,releaseSceneMaterial} from '../lib/scene-material-cache';
test('identical finishes share uniforms, stay isolated from source, and dispose after the final owner',()=>{
 const owner={},source=new MeshStandardMaterial(),create=jest.fn(()=>source.clone());
 const a=acquireSceneMaterial(owner,source,'oak',create),b=acquireSceneMaterial(owner,source,'oak',create);
 expect(a).toBe(b);expect(a).not.toBe(source);expect(create).toHaveBeenCalledTimes(1);
 const dispose=jest.spyOn(a,'dispose');releaseSceneMaterial(a);expect(dispose).not.toHaveBeenCalled();
 releaseSceneMaterial(b);expect(dispose).toHaveBeenCalledTimes(1);
 expect(acquireSceneMaterial(owner,source,'oak',create)).not.toBe(a);source.dispose();
});
test('distinct finishes and renderers never share mutable materials',()=>{
 const owner={},source=new MeshStandardMaterial(),create=()=>source.clone();
 const a=acquireSceneMaterial(owner,source,'oak',create),b=acquireSceneMaterial(owner,source,'walnut',create),c=acquireSceneMaterial({},source,'oak',create);
 expect(new Set([a,b,c]).size).toBe(3);[a,b,c].forEach(releaseSceneMaterial);source.dispose();
});
