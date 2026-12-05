let mockCleanup:(()=>void)|undefined;
const mockTransition=jest.fn((work:()=>void)=>work());
jest.mock('react',()=>({useCallback:(fn:unknown)=>fn,useEffect:(effect:()=>()=>void)=>{mockCleanup=effect()},useRef:(current:unknown)=>({current}),useState:(value:unknown)=>[value,jest.fn()],useTransition:()=>[false,mockTransition]}));
const {useWorkspaceTransition}=require('../hooks/useWorkspaceTransition');
beforeEach(()=>{jest.useFakeTimers();mockTransition.mockClear();globalThis.requestAnimationFrame=cb=>setTimeout(()=>cb(0),16) as unknown as number;globalThis.cancelAnimationFrame=id=>clearTimeout(id);});
afterEach(()=>jest.useRealTimers());
test('independent rapid controls apply together after feedback has a chance to paint',async()=>{
 const change=useWorkspaceTransition(),state={time:12,heading:180};
 change.run('Lighting',()=>{state.time=20});change.run('Lighting',()=>{state.heading=90});
 await jest.advanceTimersByTimeAsync(16);expect(state).toEqual({time:12,heading:180});
 await jest.advanceTimersByTimeAsync(16);expect(state).toEqual({time:20,heading:90});expect(mockTransition).toHaveBeenCalledTimes(1);
});
test('the final view choice wins inside one transition',async()=>{
 const change=useWorkspaceTransition();let view='single';change.run('Floors',()=>{view='stacked'});change.run('Floors',()=>{view='stacked-full'});
 await jest.advanceTimersByTimeAsync(32);expect(view).toBe('stacked-full');expect(mockTransition).toHaveBeenCalledTimes(1);
});
test('unmount cancels pending scene changes',async()=>{
 const change=useWorkspaceTransition(),apply=jest.fn();change.run('Floors',apply);mockCleanup?.();await jest.advanceTimersByTimeAsync(64);expect(apply).not.toHaveBeenCalled();
});
