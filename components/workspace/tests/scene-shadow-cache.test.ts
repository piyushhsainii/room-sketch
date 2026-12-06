let mockEffects:(()=>void)[]=[],mockFrame:()=>void,mockState:any
jest.mock('react',()=>({...jest.requireActual('react'),useLayoutEffect:(fn:()=>void)=>mockEffects.push(fn)}))
jest.mock('@react-three/fiber',()=>({useThree:(select:(s:any)=>unknown)=>select(mockState),useFrame:(fn:()=>void)=>{mockFrame=fn}}))
jest.mock('../lib/scene-asset-progress',()=>({useSceneAssetProgress:()=>({loaded:0})}))
const {SceneShadowCache}=require('../SceneShadowCache')
test('static edits request one shadow refresh; idle frames and orbit do not keep redrawing shadows',()=>{
 mockEffects=[];mockState={gl:{shadowMap:{autoUpdate:true,needsUpdate:false}},invalidate:jest.fn()}
 const transforming={current:false};SceneShadowCache({revision:{},lightingRevision:{},transforming})
 const restore=mockEffects[0]() as unknown as ()=>void;mockEffects[1]()
 expect(mockState.gl.shadowMap.autoUpdate).toBe(false);expect(mockState.gl.shadowMap.needsUpdate).toBe(true)
 mockState.gl.shadowMap.needsUpdate=false;mockState.invalidate.mockClear()
 for(let i=0;i<120;i++)mockFrame()
 expect(mockState.invalidate).not.toHaveBeenCalled();expect(mockState.gl.shadowMap.needsUpdate).toBe(false)
 transforming.current=true;mockFrame();expect(mockState.invalidate).toHaveBeenCalledTimes(1);expect(mockState.gl.shadowMap.needsUpdate).toBe(true)
 restore();expect(mockState.gl.shadowMap.autoUpdate).toBe(true)
})
