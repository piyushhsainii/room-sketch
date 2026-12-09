import {useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {BufferGeometry,Float32BufferAttribute} from 'three';
import {useReducedMotion} from 'motion/react';
import type {SceneWeather} from './lib/scene-config';
import type {SceneQuality} from './hooks/useSceneQuality';
import {precipitationPositions} from './lib/scene-weather';
export function WeatherEffects({weather,quality,radius,height,width,depth,position}:{weather:SceneWeather;quality:SceneQuality;radius:number;height:number;width:number;depth:number;position:[number,number,number]}){
 const count=quality==='high'?240:quality==='balanced'?144:72;
 const reduceMotion=useReducedMotion(),invalidate=useThree(state=>state.invalidate);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const resources=useMemo(()=>{
  const positions=precipitationPositions(count,radius,height,{halfWidth:width/2,halfDepth:depth/2}),rain=new BufferGeometry(),snow=new BufferGeometry();
  const lines=new Float32Array(count*6);
  for(let i=0;i<count;i++){lines.set(positions.subarray(i*3,i*3+3),i*6);lines.set([positions[i*3]-.12,positions[i*3+1]+.8,positions[i*3+2]],i*6+3)}
  rain.setAttribute('position',new Float32BufferAttribute(lines,3));snow.setAttribute('position',new Float32BufferAttribute(positions,3));
  return {rain,snow};
 },[count,radius,height,width,depth]);
 useEffect(()=>()=>{resources.rain.dispose();resources.snow.dispose()},[resources]);
 useEffect(()=>{invalidate();return()=>{if(timer.current!==null)clearTimeout(timer.current);timer.current=null}},[weather,reduceMotion,invalidate]);
 useFrame(({frameloop},delta)=>{
  if(reduceMotion||weather!=='rain'&&weather!=='snow')return;
  const geometry=weather==='rain'?resources.rain:resources.snow,attribute=geometry.getAttribute('position'),values=attribute.array as Float32Array;
  const stride=weather==='rain'?6:3,fall=(weather==='rain'?17:1.3)*Math.min(delta,.15);
  for(let i=0;i<count;i++){const index=i*stride+1;values[index]-=fall;if(values[index]<0)values[index]=height;if(stride===6)values[index+3]=values[index]+.8}
  attribute.needsUpdate=true;
  if(frameloop==='demand'&&timer.current===null)timer.current=setTimeout(()=>{timer.current=null;invalidate()},1000/(quality==='high'?24:quality==='balanced'?18:12));
 });
 return <group position={position} userData={{sceneWeather:true}}>
  <lineSegments geometry={resources.rain} visible={weather==='rain'} frustumCulled={false} raycast={()=>{}}><lineBasicMaterial color="#c3d6e8" transparent opacity={.6} depthWrite={false}/></lineSegments>
  <points geometry={resources.snow} visible={weather==='snow'} frustumCulled={false} raycast={()=>{}}><pointsMaterial color="#f8fbff" size={Math.max(.15,radius*.006)} transparent opacity={.85} depthWrite={false}/></points>
 </group>;
}
