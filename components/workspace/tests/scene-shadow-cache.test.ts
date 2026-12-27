let mockEffects:(()=>void)[]=[],mockFrame:()=>void,mockState:any
jest.mock('react',()=>({...jest.requireActual('react'),useLayoutEffect:(fn:()=>void)=>mockEffects.push(fn)}))
jest.mock('@react-three/fiber',()=>({useThree:(select:(s:any)=>unknown)=>select(mockState),useFrame:(fn:()=>void)=>{mockFrame=fn}}))
jest.mock('../lib/scene-asset-progress',()=>({useSceneAssetProgress:()=>({loaded:0})}))
const {SceneShadowCache}=require('../SceneShadowCache')
import { DirectionalLight, Scene } from 'three'
import { dirtyShadowScene, forgetShadowScene, SunShadowCache } from '../lib/sun-shadow-cache'

test('GPU sun owns a separate camera and refreshes on edits, transitions and device replacement', () => {
    const world = new Scene(), source = new DirectionalLight()
    const cache = new SunShadowCache()
    dirtyShadowScene(world)
    const light = cache.sync(world, source)
    expect(light.shadow.camera).not.toBe(source.shadow.camera)
    expect(light.shadow.needsUpdate).toBe(true)
    expect(light.shadow.autoUpdate).toBe(false)
    light.shadow.needsUpdate = false
    for (let i = 0; i < 120; i++) expect(cache.sync(world, source).shadow.needsUpdate).toBe(false)
    dirtyShadowScene(world)
    expect(cache.sync(world, source).shadow.needsUpdate).toBe(true)
    light.shadow.needsUpdate = false
    source.target.position.x = 42
    expect(cache.sync(world, source).shadow.needsUpdate).toBe(true)
    expect(source.shadow.autoUpdate).toBe(true)
    cache.dispose()
    const replacement = new SunShadowCache()
    expect(replacement.sync(world, source).shadow.needsUpdate).toBe(true)
    forgetShadowScene(world)
    replacement.dispose()
})
test('static edits request one shadow refresh; idle frames and orbit do not keep redrawing shadows',()=>{
 mockEffects=[];mockState={scene:{},gl:{shadowMap:{autoUpdate:true,needsUpdate:false}},invalidate:jest.fn()}
 const transforming={current:false};SceneShadowCache({revision:{},lightingRevision:{},transforming})
 const restore=mockEffects[0]() as unknown as ()=>void;mockEffects[1]()
 expect(mockState.gl.shadowMap.autoUpdate).toBe(false);expect(mockState.gl.shadowMap.needsUpdate).toBe(true)
 mockState.gl.shadowMap.needsUpdate=false;mockState.invalidate.mockClear()
 for(let i=0;i<120;i++)mockFrame()
 expect(mockState.invalidate).not.toHaveBeenCalled();expect(mockState.gl.shadowMap.needsUpdate).toBe(false)
 transforming.current=true;mockFrame();expect(mockState.invalidate).toHaveBeenCalledTimes(1);expect(mockState.gl.shadowMap.needsUpdate).toBe(true)
 restore();expect(mockState.gl.shadowMap.autoUpdate).toBe(true)
})
