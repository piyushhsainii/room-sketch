import {Scene,Group,Mesh,BoxGeometry,MeshStandardMaterial,PerspectiveCamera,Texture,PointLight,SpotLight} from 'three';
let mockState:any;
let mockLayouts:(()=>void)[]=[];
jest.mock('react',()=>({...jest.requireActual('react'),useMemo:(factory:()=>unknown)=>factory(),useRef:(value:unknown)=>({current:value}),useEffect:()=>{},useLayoutEffect:(effect:()=>void)=>{mockLayouts.push(effect)}}));
jest.mock('@react-three/fiber',()=>({useThree:(selector:(state:unknown)=>unknown)=>selector(mockState)}));
const {ScenePreparation}=require('../ScenePreparation');
function fixture(options:Record<string,unknown>={}){
 mockLayouts=[];
 const program={program:{},getUniforms:jest.fn(),getAttributes:jest.fn()};
 const context={getExtension:jest.fn(()=>null),isContextLost:jest.fn(()=>false),getProgramParameter:jest.fn(()=>true)};
 const gl={getContext:()=>context,compile:jest.fn(),render:jest.fn((_world:unknown,_view:unknown)=>{}),initTexture:jest.fn(),info:{programs:[program]}};
 let frameloop='demand';mockState={gl,size:{width:800,height:600},get frameloop(){return frameloop},scene:new Scene(),camera:new PerspectiveCamera(),setFrameloop:jest.fn((value:string)=>{frameloop=value}),invalidate:jest.fn(),get:()=>({frameloop})};
 const runtime=ScenePreparation({children:null,onProgress:jest.fn(),assets:false,loaded:0,revision:0,...options}).props.value;
 return {program,context,gl,runtime,effects:mockLayouts,control:mockLayouts.at(-1)!,warm:runtime.warm as (group:Group)=>Promise<void>};
}
beforeEach(()=>{globalThis.requestAnimationFrame=callback=>{queueMicrotask(()=>callback(0));return 1;};globalThis.cancelAnimationFrame=()=>{};});
test('a shader disposed while waiting is skipped, so asset replacement cannot leave readiness pending',async()=>{
 const {gl,program,warm}=fixture();
 globalThis.requestAnimationFrame=callback=>{queueMicrotask(()=>{gl.info.programs=[];callback(0)});return 1;};
 await warm(new Group());expect(program.getUniforms).not.toHaveBeenCalled();
});
test('shader reflection and texture uploads are retained across batches, with changed textures uploaded again',async()=>{
 const {gl,program,warm}=fixture();const texture=new Texture({width:1,height:1} as HTMLImageElement);
 const group=new Group();group.add(new Mesh(new BoxGeometry(),new MeshStandardMaterial({map:texture})));
 await warm(group);await warm(group);
 expect(program.getUniforms).toHaveBeenCalledTimes(1);expect(gl.initTexture).toHaveBeenCalledTimes(1);
 texture.needsUpdate=true;await warm(group);expect(gl.initTexture).toHaveBeenCalledTimes(2);
});
test('parallel compilation yields until ready and releases safely when the context is lost',async()=>{
 const {context,program,warm}=fixture();
 context.getExtension.mockReturnValue({COMPLETION_STATUS_KHR:1} as any);
 context.getProgramParameter.mockReturnValueOnce(false).mockReturnValueOnce(true);
 await warm(new Group());expect(context.getProgramParameter).toHaveBeenCalledTimes(2);expect(program.getUniforms).toHaveBeenCalledTimes(1);
 const lost=fixture();lost.context.isContextLost.mockReturnValue(true);
 await expect(lost.warm(new Group())).rejects.toThrow('WebGL context lost');
 expect(lost.program.getUniforms).not.toHaveBeenCalled();
});

test('read-only previews can stage geometry without precompiling all shaders before the first draw',async()=>{
 const {gl,runtime,effects,warm}=fixture({prewarmShaders:false});
 const draw=gl.render;
 const cleanups=effects.map(effect=>effect() as unknown).filter((value):value is ()=>void=>typeof value==='function');
 await warm(new Group());
 expect(gl.compile).not.toHaveBeenCalled();
 gl.render(mockState.scene,mockState.camera);
 expect(draw).toHaveBeenCalledTimes(1);
 expect(runtime.isBusy()).toBe(false);
 cleanups.forEach(cleanup=>cleanup());runtime.queue.dispose();
});

test('the committed scene owns drawing: pending work stays stopped and idle work resumes demand rendering',async()=>{
 const {runtime,control}=fixture();runtime.queue.enqueue({},async()=>{});
 control();expect(mockState.get().frameloop).toBe('never');
 await new Promise(resolve=>setTimeout(resolve,0));control();
 expect(mockState.get().frameloop).toBe('demand');expect(mockState.invalidate).toHaveBeenCalled();runtime.queue.dispose();
});
test.each([{assets:true},{suspended:true}])('assets or suspension prevent an outer canvas update from restarting drawing: %p',options=>{
 const {runtime,control}=fixture({...options,frameLoop:'always'});control();expect(mockState.get().frameloop).toBe('never');runtime.queue.dispose();
});

test('the actual draw is guarded when committed lights change after the outer revision',async()=>{
 const {gl,runtime,effects}=fixture();const draw=gl.render;
 const cleanups=effects.map(effect=>effect() as unknown).filter((value):value is ()=>void=>typeof value==='function');
 const scene=mockState.scene as Scene,camera=mockState.camera as PerspectiveCamera;
 const point=new PointLight();scene.add(point);
 gl.render(scene,camera);expect(draw).not.toHaveBeenCalled();
 await new Promise(resolve=>setTimeout(resolve,0));gl.render(scene,camera);expect(draw).toHaveBeenCalledTimes(1);
 point.intensity=3;gl.render(scene,camera);expect(draw).toHaveBeenCalledTimes(2);
 scene.add(new SpotLight());gl.render(scene,camera);expect(draw).toHaveBeenCalledTimes(2);
 await new Promise(resolve=>setTimeout(resolve,0));gl.render(scene,camera);expect(draw).toHaveBeenCalledTimes(3);
 cleanups.forEach(cleanup=>cleanup());runtime.queue.dispose();
});

test('disposing a floor while preparation yields prevents stale GPU work',async()=>{
 const {runtime,program,warm}=fixture();
 globalThis.requestAnimationFrame=callback=>{queueMicrotask(()=>{runtime.dispose();callback(0)});return 1;};
 await warm(new Group());
 expect(program.getUniforms).not.toHaveBeenCalled();
});

test('superseded batches stop waiting for shaders and leave the replacement usable',async()=>{
 const {runtime,program,context}=fixture();
 context.getExtension.mockReturnValue({COMPLETION_STATUS_KHR:1} as any);
 context.getProgramParameter.mockReturnValueOnce(false);
 let obsolete=false;
 globalThis.requestAnimationFrame=callback=>{queueMicrotask(()=>{obsolete=true;callback(0)});return 1;};
 await runtime.warm(new Group(),()=>obsolete);
 expect(program.getUniforms).not.toHaveBeenCalled();
 expect(context.getProgramParameter).not.toHaveBeenCalled();
 await runtime.warm(new Group());
 expect(program.getUniforms).toHaveBeenCalledTimes(1);
 runtime.dispose();
});

test('a Canvas resize reset cannot leave a prepared 3D-only view stopped',async()=>{
 const {runtime,control}=fixture();control();expect(mockState.get().frameloop).toBe('demand');
 mockState.setFrameloop('never');mockState.size={width:1600,height:900};control();
 expect(mockState.get().frameloop).toBe('demand');expect(mockState.invalidate).toHaveBeenCalled();
 runtime.queue.enqueue({},async()=>{});mockState.setFrameloop('never');control();expect(mockState.get().frameloop).toBe('never');
 await new Promise(resolve=>setTimeout(resolve,0));control();expect(mockState.get().frameloop).toBe('demand');runtime.queue.dispose();
});
