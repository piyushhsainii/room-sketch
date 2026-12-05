import type {Material} from 'three';
type Entry={material:Material;references:number;remove:()=>void};
const owners=new WeakMap<object,WeakMap<Material,Map<string,Entry>>>();
const entries=new WeakMap<Material,Entry>();
/** Share identical immutable finishes within one renderer; release after the last instance. */
export function acquireSceneMaterial(owner:object,source:Material,signature:string,create:()=>Material):Material{
 let sources=owners.get(owner);if(!sources){sources=new WeakMap();owners.set(owner,sources);}
 let variants=sources.get(source);if(!variants){variants=new Map();sources.set(source,variants);}
 const existing=variants.get(signature);if(existing){existing.references++;return existing.material;}
 const material=create(),entry:Entry={material,references:1,remove:()=>variants!.delete(signature)};
 variants.set(signature,entry);entries.set(material,entry);return material;
}
export function releaseSceneMaterial(material:Material){
 const entry=entries.get(material);if(!entry)return;
 if(--entry.references===0){entry.remove();entries.delete(material);material.dispose();}
}
