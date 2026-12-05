import type {SceneConfig,SceneWeather} from './scene-config';
import {sunLightColor} from './sunPosition';
export const WEATHER_CHOICES=[{value:'fair',label:'Fair'},{value:'cloudy',label:'Cloudy'},{value:'rain',label:'Rain'},{value:'snow',label:'Snow'}] as const;
export const DAY_PRESETS=[{label:'Morning',time:9},{label:'Midday',time:12},{label:'Late day',time:17},{label:'Night',time:21}] as const;
export function normalizeHeading(value:number){return Number.isFinite(value)?((value%360)+360)%360:180}
export function normalizeSceneTime(value:number){return Number.isFinite(value)?(((Math.round(value*60)%1440)+1440)%1440)/60:12}
export function sceneTimeLabel(value:number){const time=normalizeSceneTime(value),minutes=Math.round(time*60);return `${Math.floor(minutes/60).toString().padStart(2,'0')}:${(minutes%60).toString().padStart(2,'0')}`}
export function parseSceneTime(value:string):number|null{if(!/^\d{2}:\d{2}$/.test(value))return null;const [h,m]=value.split(':').map(Number);return h<24&&m<60?h+m/60:null}
export function sceneDayPeriod(value:number){const time=normalizeSceneTime(value);return time<6||time>19.5?'Night':time<8?'Dawn':time<11?'Morning':time<15?'Midday':'Late day'}
export function sceneWeather(value:unknown):SceneWeather{return WEATHER_CHOICES.some(choice=>choice.value===value)?value as SceneWeather:'fair'}
/** Scene changes activate the sunlight tool; no separate enable switch is required. */
export function directSunPatch(patch:Partial<SceneConfig>):Partial<SceneConfig>{
 return {...patch,sunToolEnabled:true,...(patch.sunTimeOfDay!==undefined?{sunTimeOfDay:normalizeSceneTime(patch.sunTimeOfDay)}:{}),...(patch.sunCompassHeading!==undefined?{sunCompassHeading:normalizeHeading(patch.sunCompassHeading)}:{})};
}
/** Approximate black-body colour in sRGB, used by Three's directional-light colour. */
export function sunlightTemperatureColor(kelvin:number):string{
 const t=Math.max(2000,Math.min(10000,Number.isFinite(kelvin)?kelvin:6500))/100;
 const r=t<=66?255:329.698727446*Math.pow(t-60,-.1332047592);
 const g=t<=66?99.4708025861*Math.log(t)-161.1195681661:288.1221695283*Math.pow(t-60,-.0755148492);
 const b=t>=66?255:t<=19?0:138.5177312231*Math.log(t-10)-305.0447927307;
 return '#'+[r,g,b].map(value=>Math.round(Math.max(0,Math.min(255,value))).toString(16).padStart(2,'0')).join('');
}
export function sceneSunlightColor(config:Pick<SceneConfig,'sunTemperatureK'>,time:number,enabled:boolean){return !enabled?'#FFF5E8':config.sunTemperatureK===undefined?sunLightColor(time):sunlightTemperatureColor(config.sunTemperatureK)}
export function weatherAppearance(mode:SceneWeather,night:boolean){
 const settings={
  fair:{sun:1,environment:1,sky:night?'#17202f':'#EFEFEC',fog:0},
  cloudy:{sun:.45,environment:.85,sky:night?'#26313d':'#aebbc7',fog:.2},
  rain:{sun:.28,environment:.65,sky:night?'#1d2835':'#7d91a4',fog:.45},
  snow:{sun:.6,environment:1.05,sky:night?'#455164':'#c9d3dc',fog:.3},
 }[mode];return settings;
}
/** Deterministic particles stay outside the model footprint, never inside rooms. */
export function precipitationPositions(count:number,radius:number,height:number,footprint?:{halfWidth:number;halfDepth:number}){
 const positions=new Float32Array(count*3);
 for(let i=0;i<count;i++){const angle=i*2.3999632297,ring=radius*(1.05+((i*37)%101)/150);positions[i*3]=Math.cos(angle)*ring;positions[i*3+1]=((i*53)%101)/101*height;positions[i*3+2]=Math.sin(angle)*ring;
  if(footprint){const side=i%4,gap=.4+((i*61)%101)/101*Math.min(3,radius*.3),lane=((i*37)%101)/101*2-1;
   positions[i*3]=side<2?(side===0?-1:1)*(footprint.halfWidth+gap):lane*(footprint.halfWidth+2);
   positions[i*3+2]=side>=2?(side===2?-1:1)*(footprint.halfDepth+gap):lane*(footprint.halfDepth+2);
  }
 }
 return positions;
}
