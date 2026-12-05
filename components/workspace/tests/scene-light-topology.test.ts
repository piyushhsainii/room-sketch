import {Scene,Group,PerspectiveCamera,PointLight,SpotLight} from 'three';
import {sceneLightTopology} from '../lib/scene-light-topology';
test('topology follows committed types, visibility, layers and shadow flags, but ignores uniform-only changes',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),a=new PointLight(),b=new SpotLight(),hidden=new Group();
 scene.add(a,b,hidden);hidden.visible=false;hidden.add(new PointLight());
 const original=sceneLightTopology(scene,camera);a.position.x=42;a.intensity=3;a.color.set('red');expect(sceneLightTopology(scene,camera)).toBe(original);
 a.castShadow=true;expect(sceneLightTopology(scene,camera)).not.toBe(original);a.castShadow=false;
 b.layers.set(1);expect(sceneLightTopology(scene,camera)).not.toBe(original);b.layers.set(0);
 expect(sceneLightTopology(scene,camera)).toBe(original);scene.remove(b);scene.add(new PointLight());expect(sceneLightTopology(scene,camera)).not.toBe(original);
});
