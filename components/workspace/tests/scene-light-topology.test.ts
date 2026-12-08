import {Scene,Group,PerspectiveCamera,PointLight,SpotLight,Fog,FogExp2,Texture} from 'three';
import {sceneLightTopology} from '../lib/scene-light-topology';
test('topology follows committed types, visibility, layers and shadow flags, but ignores uniform-only changes',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),a=new PointLight(),b=new SpotLight(),hidden=new Group();
 scene.add(a,b,hidden);hidden.visible=false;hidden.add(new PointLight());
 const original=sceneLightTopology(scene,camera);a.position.x=42;a.intensity=3;a.color.set('red');expect(sceneLightTopology(scene,camera)).toBe(original);
 a.intensity=0;b.intensity=0;expect(sceneLightTopology(scene,camera)).toBe(original);
 a.castShadow=true;expect(sceneLightTopology(scene,camera)).not.toBe(original);a.castShadow=false;
 b.layers.set(1);expect(sceneLightTopology(scene,camera)).not.toBe(original);b.layers.set(0);
 expect(sceneLightTopology(scene,camera)).toBe(original);scene.remove(b);scene.add(new PointLight());expect(sceneLightTopology(scene,camera)).not.toBe(original);
});

test('weather fog and environment shader families prepare again, while uniform-only haze changes stay immediate',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),clear=sceneLightTopology(scene,camera);
 scene.fog=new Fog('gray',10,100);const hazy=sceneLightTopology(scene,camera);expect(hazy).not.toBe(clear);
 scene.fog.near=15;scene.fog.far=90;scene.fog.color.set('blue');expect(sceneLightTopology(scene,camera)).toBe(hazy);
 scene.fog=new FogExp2('gray',.01);expect(sceneLightTopology(scene,camera)).not.toBe(hazy);
 scene.environment=new Texture();expect(sceneLightTopology(scene,camera)).not.toBe(hazy);
});
