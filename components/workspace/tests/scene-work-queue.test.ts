import {SceneWorkQueue,type SceneWorkProgress} from '../lib/scene-work-queue';
beforeEach(()=>{
 jest.useFakeTimers();
 globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16) as unknown as number;
 globalThis.cancelAnimationFrame=handle=>clearTimeout(handle);
});
afterEach(()=>{jest.useRealTimers();});
test('commits one batch at a time and yields a frame before the next',async()=>{
 const calls:string[]=[],progress:SceneWorkProgress[]=[];let complete!:()=>void;
 const queue=new SceneWorkQueue(state=>progress.push(state));
 queue.enqueue({},()=>{calls.push('first');return new Promise(resolve=>{complete=resolve;});});
 queue.enqueue({},async()=>{calls.push('second');});
 await jest.advanceTimersByTimeAsync(16);expect(calls).toEqual(['first']);
 await jest.advanceTimersByTimeAsync(1000);expect(calls).toEqual(['first']);
 complete();await Promise.resolve();expect(calls).toEqual(['first']);
 await jest.advanceTimersByTimeAsync(16);expect(calls).toEqual(['first','second']);
 expect(progress.at(-1)).toMatchObject({busy:false,pending:0,completed:2});queue.dispose();
});
test('superseded work is coalesced and cancelling the old job cannot cancel its replacement',async()=>{
 const calls:string[]=[],key={};const queue=new SceneWorkQueue(()=>{});
 const cancel=queue.enqueue(key,async()=>{calls.push('stale');});
 queue.enqueue(key,async()=>{calls.push('latest');});cancel();
 await jest.advanceTimersByTimeAsync(16);expect(calls).toEqual(['latest']);queue.dispose();
});
test('errors release the queue; disposal cancels frames and Strict Mode restart remains usable',async()=>{
 const error=jest.fn(),calls:string[]=[];const queue=new SceneWorkQueue(()=>{},error);
 queue.enqueue({},async()=>{throw Error('Fixture failure');});queue.enqueue({},async()=>{calls.push('next');});
 await jest.advanceTimersByTimeAsync(32);expect(error).toHaveBeenCalledTimes(1);expect(calls).toEqual(['next']);
 queue.enqueue({},async()=>{calls.push('cancelled');});queue.dispose();await jest.advanceTimersByTimeAsync(100);
 expect(calls).toEqual(['next']);queue.resume();queue.enqueue({},async()=>{calls.push('resumed');});
 await jest.advanceTimersByTimeAsync(16);expect(calls).toEqual(['next','resumed']);queue.dispose();
});
