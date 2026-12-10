import { coalesceWorkspaceUpdate } from '../lib/workspace-transition-queue';
test('rapid floor selections apply only the latest floor and preserve independent controls', () => {
 const calls:string[]=[];
 let updates = coalesceWorkspaceUpdate([], {key:'floor',apply:()=>calls.push('first')});
 updates=coalesceWorkspaceUpdate(updates,{apply:()=>calls.push('independent')});
 updates=coalesceWorkspaceUpdate(updates,{key:'floor',apply:()=>calls.push('second')});
 updates=coalesceWorkspaceUpdate(updates,{key:'floor',apply:()=>calls.push('latest')});
 updates.forEach(update=>update.apply());expect(calls).toEqual(['independent','latest']);
});
