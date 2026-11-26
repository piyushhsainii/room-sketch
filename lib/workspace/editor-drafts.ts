import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';
import type { SceneConfig } from '@/components/workspace/lib/scene-config';

export type EditorSnapshot = { projectFloorPlan: ProjectFloorPlan; sceneConfig: SceneConfig };
export type EditorDraft = EditorSnapshot & { projectId: string; base: string; tabId?: string; savedAt: number };

let tabId: string;
function currentTab() { return tabId ??= crypto.randomUUID(); }

function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('roomsketch-editor-drafts', 2);
    request.onupgradeneeded = event => {
      const create = (records: EditorDraft[] = []) => {
        const store = request.result.createObjectStore('drafts', { keyPath: ['projectId', 'base', 'tabId'] });
        store.createIndex('project', 'projectId');
        records.forEach(record => store.put({ ...record, tabId: record.tabId ?? 'legacy' }));
      };
      if (event.oldVersion === 0) create();
      else {
        const previous = request.transaction!.objectStore('drafts').getAll();
        previous.onsuccess = () => { request.result.deleteObjectStore('drafts'); create(previous.result); };
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close older editor tabs to upgrade local draft storage.'));
  });
}

async function drafts<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDrafts();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      const request = run(transaction.objectStore('drafts'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function getEditorDraft(projectId: string) {
  const records: EditorDraft[] = await drafts('readonly', store => store.index('project').getAll(projectId));
  return records.sort((a, b) => b.savedAt - a.savedAt)[0];
}

export function saveEditorDraft(projectId: string, revision: string | null, snapshot: EditorSnapshot) {
  const record: EditorDraft = { ...snapshot, projectId, base: revision ?? '', tabId: currentTab(), savedAt: Date.now() };
  return drafts('readwrite', store => store.put(record));
}

export function clearEditorDraft(projectId: string, revision: string | null, before = Date.now(), sourceTab = currentTab()) {
  return drafts('readwrite', store => {
    const key = [projectId, revision ?? '', sourceTab];
    const request: IDBRequest<EditorDraft | undefined> = store.get(key);
    request.onsuccess = () => {
      if (request.result && request.result.savedAt <= before) store.delete(key);
    };
    return request;
  });
}
