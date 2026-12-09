import {DAY_PRESETS,directSunPatch,normalizeHeading,normalizeSceneTime,parseSceneTime,precipitationPositions,sceneDayPeriod,sceneTimeLabel,sceneWeather,sceneSunlightColor,sunlightTemperatureColor,weatherAppearance} from '../lib/scene-weather';
import {sunPosition,sunVectorFromAngles} from '../lib/sunPosition';
test('minute-precise clock edits round-trip and invalid input cannot corrupt scene time',()=>{
 expect(parseSceneTime('11:50')).toBeCloseTo(11+50/60);expect(sceneTimeLabel(parseSceneTime('11:50')!)).toBe('11:50');
 expect(parseSceneTime('24:00')).toBeNull();expect(parseSceneTime('12:60')).toBeNull();expect(parseSceneTime('bad')).toBeNull();
 expect(normalizeSceneTime(24)).toBe(0);expect(normalizeSceneTime(NaN)).toBe(12);expect(normalizeHeading(-1)).toBe(359);expect(normalizeHeading(361)).toBe(1);
});
test('midday and late-day presets move the real sun elevation, and compass edits change its direction',()=>{
 const midday=DAY_PRESETS.find(p=>p.label==='Midday')!,late=DAY_PRESETS.find(p=>p.label==='Late day')!;
 expect(sceneDayPeriod(midday.time)).toBe('Midday');expect(sceneDayPeriod(late.time)).toBe('Late day');
 expect(sunPosition(midday.time,0).elevation).toBeGreaterThan(sunPosition(late.time,0).elevation);
 const north=sunVectorFromAngles(0,45,10),east=sunVectorFromAngles(90,45,10);
 expect(north.z).toBeLessThan(0);expect(Math.abs(north.x)).toBeLessThan(.001);expect(east.x).toBeGreaterThan(0);
});
test('direct controls activate sunlight and persist optional weather/temperature fields without changing other settings',()=>{
 const config={wallRoughness:.8,rooms:[{roomId:'living'}],sunToolEnabled:false};
 const patch=directSunPatch({sunTimeOfDay:17,sunCompassHeading:450,weather:'rain',sunTemperatureK:3500});
 const saved=JSON.parse(JSON.stringify({...config,...patch}));
 expect(saved).toMatchObject({sunToolEnabled:true,sunTimeOfDay:17,sunCompassHeading:90,weather:'rain',sunTemperatureK:3500,wallRoughness:.8,rooms:config.rooms});
 expect(directSunPatch({sunToolEnabled:false}).sunToolEnabled).toBe(true);
 expect(JSON.parse(JSON.stringify({...saved,...directSunPatch({sunTemperatureK:undefined})}))).not.toHaveProperty('sunTemperatureK');
});
test('temperature changes the actual sunlight colour while keeping values finite and clamped',()=>{
 const warm=sunlightTemperatureColor(2700),cool=sunlightTemperatureColor(9000);
 expect(sceneSunlightColor({sunTemperatureK:2700},12,true)).toBe(warm);expect(sceneSunlightColor({},12,false)).toBe('#FFF5E8');expect(sceneSunlightColor({},12,true)).toBe('#FFF5E8');
 expect(warm).not.toBe(cool);expect(parseInt(warm.slice(1,3),16)).toBeGreaterThan(parseInt(warm.slice(5),16));
 expect(parseInt(cool.slice(5),16)).toBeGreaterThan(parseInt(cool.slice(1,3),16));
 expect(sunlightTemperatureColor(0)).toBe(sunlightTemperatureColor(2000));expect(sunlightTemperatureColor(Infinity)).toMatch(/^#[0-9a-f]{6}$/);
});
test('weather is functional lighting and atmosphere, with backwards-compatible fair defaults',()=>{
 expect(sceneWeather(undefined)).toBe('fair');expect(sceneWeather('unknown')).toBe('fair');
 expect(weatherAppearance('fair',false)).toMatchObject({sun:1,environment:1,fog:0});
 for(const mode of ['cloudy','rain','snow'] as const){expect(weatherAppearance(mode,false).sun).toBeLessThan(1);expect(weatherAppearance(mode,false).fog).toBeGreaterThan(0)}
 expect(weatherAppearance('rain',true).sky).not.toBe(weatherAppearance('rain',false).sky);
});
test('precipitation stays bounded outside the model and deterministic across renders',()=>{
 const positions=precipitationPositions(144,20,15);expect(positions.length).toBe(144*3);expect(positions).toEqual(precipitationPositions(144,20,15));
 for(let i=0;i<144;i++){expect(Math.hypot(positions[i*3],positions[i*3+2])).toBeGreaterThan(20);expect(positions[i*3+1]).toBeGreaterThanOrEqual(0);expect(positions[i*3+1]).toBeLessThan(15)}
});

test('outdoor precipitation stays close to the building without falling through its footprint',()=>{
 const positions=precipitationPositions(240,10,15,{halfWidth:4,halfDepth:6});
 for(let i=0;i<240;i++){const x=Math.abs(positions[i*3]),z=Math.abs(positions[i*3+2]);expect(x>4||z>6).toBe(true);expect(x).toBeLessThan(8);expect(z).toBeLessThan(10)}
});
