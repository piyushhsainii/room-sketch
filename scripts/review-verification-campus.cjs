// Exercise the real production editor with an isolated, headless local browser.
// No sign-in, project writes, or deployment. Evidence includes asset fallback status.
require('./verify-reference-reconstruction.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { renderEditorReview } = require('../mcp/editor-review-render');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'artifacts/verification-campus/native');
fs.mkdirSync(output, { recursive: true });
const children = [], handles = [];
let manifest;
function start(command, args, env, label) {
  const log = fs.openSync(path.join(output, label + '.log'), 'w'); handles.push(log);
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', log, log] });
  children.push(child); child.on('error', error => console.error(label, error.message)); return child;
}
async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.ok) return r; } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('Local review service did not start: ' + url);
}
async function main() {
  process.env.MCP_WEBGL_REVIEW = 'true';
  process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = '60000';
  process.env.MCP_WEBGL_APP_ORIGIN = 'http://127.0.0.1:3138';
  start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3138', '-H', '127.0.0.1'], { MCP_WEBGL_REVIEW: 'true' }, 'app');
  start('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9238',
    '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--user-data-dir=' + path.join(output, 'browser-profile'), 'about:blank'], {}, 'browser');
  const version = await (await waitFor('http://127.0.0.1:9238/json/version')).json();
  process.env.MCP_WEBGL_BROWSER_WS = version.webSocketDebuggerUrl;
  await waitFor(process.env.MCP_WEBGL_APP_ORIGIN + '/internal/workspace-review');
  const document = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/mcp-reference-audit/rendered/verification-campus.build/document.json'), 'utf8'));
  const hash = text => createHash('sha256').update(text).digest('hex');
  manifest = { status: 'running', build_id: fs.readFileSync(path.join(root, '.next/BUILD_ID'), 'utf8').trim(),
    document_sha256: hash(JSON.stringify(document)), expected_views: 9, timeout_ms: 60000,
    sources: Object.fromEntries(['components/workspace/WorkspaceReviewCanvas.tsx', 'components/workspace/objects/line-walls-3d.tsx',
      'mcp/editor-review-render.ts'].map(file => [file, hash(fs.readFileSync(path.join(root, file)))])) };
  fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const evidence = [];
  for (const floor of document.projectFloorPlan.floors) for (const view of ['cutaway', 'eye_level', 'exterior']) {
    const result = await renderEditorReview(document, floor.id, [view]);
    const file = floor.order + '-' + view + '.jpg';
    fs.writeFileSync(path.join(output, file), Buffer.from(result.images[0].data, 'base64'));
    evidence.push({ floor: floor.label, floor_id: floor.id, file, ...result.evidence[0] });
    fs.writeFileSync(path.join(output, 'evidence.json'), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify({ floor: floor.label, view, assets: result.evidence[0].assets }));
  }
  manifest.status = 'passed'; manifest.captured_views = evidence.length;
  fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
main().catch(error => {
  fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({ ...manifest, status: 'failed', error: error.message, details: error.details }, null, 2));
  console.error(error.message, error.details); process.exitCode = 1;
}).finally(() => {
  children.forEach(child => child.kill()); handles.forEach(fd => fs.closeSync(fd));
});
