import type {EditorSnapshot} from '@/lib/workspace/editor-drafts';
import {emptyDocument} from '@/mcp/document';
// Two module instances model separate tabs; IndexedDB remains shared.
test('refreshing or clearing a clean tab cannot erase another tab draft or a newer write',async()=>{
 const records=new Map<string,unknown>();
 const key=(value:unknown)=>JSON.stringify(value);
 const request=(result:unknown)=>{const r={result,onsuccess:undefined as (()=>void)|undefined};queueMicrotask(()=>r.onsuccess?.());return r;};
 const store={
  put:(record:{projectId:string;base:string;tabId:string})=>{records.set(key([record.projectId,record.base,record.tabId]),record);return request(undefined);},
  get:(id:unknown)=>request(records.get(key(id))),
  delete:(id:unknown)=>{records.delete(key(id));return request(undefined);},
  index:()=>({getAll:(projectId:string)=>request([...records.values()].filter(value=>(value as {projectId:string}).projectId===projectId))}),
 };
 const db={close:()=>{},transaction:()=>{const tx={objectStore:()=>store,oncomplete:undefined as (()=>void)|undefined};setTimeout(()=>tx.oncomplete?.(),0);return tx;}};
 Object.defineProperty(globalThis,'indexedDB',{value:{open:()=>request(db)},configurable:true});
 let first!:typeof import('@/lib/workspace/editor-drafts'),second!:typeof import('@/lib/workspace/editor-drafts');
 jest.isolateModules(()=>{first=require('@/lib/workspace/editor-drafts');});
 jest.isolateModules(()=>{second=require('@/lib/workspace/editor-drafts');});
 const document=emptyDocument();const snapshot:EditorSnapshot={projectFloorPlan:document.projectFloorPlan,sceneConfig:document.sceneConfig};
 try{
  await first.saveEditorDraft('project','base',snapshot);
  await second.saveEditorDraft('project','base',snapshot);
  expect(records.size).toBe(2);
  await first.clearEditorDraft('project','base');
  expect(records.size).toBe(1);
  expect(await second.getEditorDraft('project')).toMatchObject({projectId:'project',base:'base'});
  // A stale dismissal timestamp must preserve a draft written since the prompt opened.
  await second.clearEditorDraft('project','base',0);
  expect(records.size).toBe(1);
 }finally{Reflect.deleteProperty(globalThis,'indexedDB');}
});
