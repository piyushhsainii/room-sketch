import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = process.cwd();
const route = resolve(root, 'app/qa-mcp-reliability');
const port = 3127, debugPort = 9347;
const profile = await mkdtemp(join(tmpdir(), 'roomsketch-revisions-'));
const origin = process.env.ROOMSKETCH_UI_ORIGIN ?? `http://127.0.0.1:${port}`;
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Use a local development server for this fixture.');
let server, chrome, socket;
let serverOutput = '';
let created = false;
const fixture = `"use client";
import { useEffect, useState } from 'react';
import { ProjectRevisionControls } from '@/components/workspace/ProjectRevisionControls';
import { DEFAULT_FP } from '@/components/workspace/lib/constants';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';
import type { SceneConfig } from '@/components/workspace/lib/scene-config';
import { saveEditorDraft, getEditorDraft, type EditorDraft } from '@/lib/workspace/editor-drafts';

const id = '00000000-0000-4000-8000-000000000001';
const original = '00000000-0000-4000-8000-000000000002';
const saved = '00000000-0000-4000-8000-000000000003';
const snapshot = {
  projectFloorPlan: { floors: [{ id: 'ground', label: 'Ground', order: 0, elevation: 0, visible: true,
    state: { ...DEFAULT_FP, rooms: [{ id: 'room', label: 'Local study', x: 0, z: 0, width: 4, depth: 4 }] } }],
    activeFloorId: 'ground', viewMode: 'single', showUnderlay: true, roof: { type: 'none', visible: false } } as ProjectFloorPlan,
  sceneConfig: { rooms: [], lights: [], ambientIntensity: .6 } as unknown as SceneConfig,
};
const remote = structuredClone(snapshot);
remote.projectFloorPlan.floors[0].state.rooms[0].width = 6;

export default function Fixture() {
  const [ready, setReady] = useState(false);
  const [base, setBase] = useState<string | null>(original);
  const [dirty, setDirty] = useState(true);
  const [draft, setDraft] = useState<EditorDraft>();
  const [status, setStatus] = useState('Local changes open');
  useEffect(() => {
    const previous = window.fetch;
    window.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/api/workspace/project-revisions')) return Response.json({ revision: saved, source: 'mcp', history_available: false });
      if (url.includes('/api/workspace/floorplan-editor-state')) return Response.json({ floorplan_editor_state: { ...remote, revision: saved } });
      return previous(input, init);
    };
    async function prepare() {
      if (new URLSearchParams(location.search).has('legacy')) {
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('roomsketch-editor-drafts', 1);
          request.onupgradeneeded = () => {
            const store = request.result.createObjectStore('drafts', { keyPath: ['projectId', 'base'] });
            store.createIndex('project', 'projectId');
          };
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const transaction = request.result.transaction('drafts', 'readwrite');
            transaction.objectStore('drafts').put({ ...snapshot, projectId: id, base: original, savedAt: 1 });
            transaction.oncomplete = () => { request.result.close(); resolve(); };
            transaction.onabort = () => reject(transaction.error);
          };
        });
      }
      setReady(true);
    }
    void prepare();
    return () => { window.fetch = previous; };
  }, []);
  return <main><p role="status">{status}</p>{ready && <ProjectRevisionControls projectId={id} base={base} dirty={dirty}
    conflict={false} draft={draft} getSnapshot={() => snapshot} onCancelConflict={() => {}} onCopy={async () => {}}
    onDismissDraft={() => setDraft(undefined)} onRestore={async () => {}}
    onRecover={local => { setBase(local.base); setDirty(true); setDraft(undefined); setStatus('Recovered local draft'); }}
    onReload={async () => { await saveEditorDraft(id, original, snapshot); setDraft(await getEditorDraft(id));
      setBase(saved); setDirty(false); setStatus('Saved design loaded'); }} />}</main>;
}
`;

async function eventually(check, label) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const value = await check();
    if (value) return value;
    if (server?.exitCode !== null && server?.exitCode !== undefined) throw new Error(serverOutput);
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${label}. ${serverOutput.slice(-1500)}`);
}

try {
  await mkdir(route); created = true;
  await writeFile(join(route, 'page.tsx'), fixture);
  if (!process.env.ROOMSKETCH_UI_ORIGIN) {
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', String(port), '-H', '127.0.0.1'],
      { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { serverOutput = (serverOutput + data).slice(-6000); });
  }
  await eventually(async () => {
    try { return (await fetch(origin + '/qa-mcp-reliability')).ok; } catch { return false; }
  }, 'fixture server');
  chrome = spawn(process.env.CHROME_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome'),
    ['--headless', '--no-first-run', '--disable-background-networking', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  let launchError;
  chrome.on('error', error => { launchError = error; });
  const tab = await eventually(async () => {
    if (launchError) throw launchError;
    try { return (await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r => r.json())).find(tab => tab.type === 'page'); }
    catch { return undefined; }
  }, 'headless browser');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const pending = new Map(); let sequence = 0;
  socket.onmessage = event => {
    const message = JSON.parse(event.data), request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Browser evaluation failed.');
    return result.result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: origin + '/qa-mcp-reliability?legacy=1' });
  await eventually(() => evaluate(`document.body.innerText.includes('An agent updated this project')`).catch(() => false), 'remote update banner');
  const click = async label => evaluate(`Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === ${JSON.stringify(label)})?.click()`);
  await click('Review changes');
  await eventually(() => evaluate(`document.querySelector('dialog')?.open && document.querySelectorAll('[aria-label="Design comparison"] img').length === 2`), 'visual comparison');
  assert.equal(await evaluate(`document.querySelector('[aria-label="Design comparison"]').innerText.includes('modified')`), true);
  if (process.env.ROOMSKETCH_UI_SCREENSHOT) {
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(resolve(process.env.ROOMSKETCH_UI_SCREENSHOT), Buffer.from(screenshot.data, 'base64'));
  }
  await click('Load latest');
  await eventually(() => evaluate(`document.body.innerText.includes('Saved design loaded') && document.body.innerText.includes('Recover unsaved edits')`), 'preserved recovery draft');
  await click('Recover unsaved edits');
  await eventually(() => evaluate(`document.body.innerText.includes('Recovered local draft')`), 'draft recovery');
  await evaluate(`window.secondEditor = window.open('/qa-mcp-reliability', '_blank'); true`);
  await eventually(() => evaluate(`window.secondEditor?.document.body.innerText.includes('An agent updated this project')`).catch(() => false), 'second editor tab');
  await evaluate(`Array.from(window.secondEditor.document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Load latest').click()`);
  await eventually(() => evaluate(`window.secondEditor.document.body.innerText.includes('Saved design loaded')`), 'second-tab draft');
  const records = await evaluate(`new Promise((resolve, reject) => {
    const request = indexedDB.open('roomsketch-editor-drafts', 2);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const transaction = request.result.transaction('drafts', 'readonly');
      const rows = transaction.objectStore('drafts').getAll();
      transaction.oncomplete = () => { request.result.close(); resolve(rows.result.map(row => row.tabId)); };
    };
  })`);
  assert.equal(records.length, 3);
  assert.equal(new Set(records).size, 3);
  assert.ok(records.includes('legacy'));
  console.log('PASS remote update banner, visual comparison, recovery, legacy migration, and two-tab draft isolation');
} finally {
  socket?.close();
  const stop = async child => {
    if (!child || child.exitCode !== null) return;
    if (process.platform === 'win32') {
      await new Promise(resolve => spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).once('exit', resolve));
    } else child.kill();
  };
  await stop(chrome); await stop(server);
  assert.ok(route.startsWith(resolve(root, 'app') + sep) && route === resolve(root, 'app/qa-mcp-reliability'));
  if (created) await rm(route, { recursive: true, force: true });
  assert.ok(resolve(profile).startsWith(resolve(tmpdir()) + sep) && profile.includes('roomsketch-revisions-'));
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
