// Real WebGL pixel regressions and A/B benchmark. No app/account/project writes.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..'), output = path.join(root, 'artifacts/light-containment');
const hardware = process.argv.includes('--hardware') || process.env.CONTAINMENT_HARDWARE === '1';
fs.mkdirSync(output, { recursive: true });
const delay = ms => new Promise(r => setTimeout(r, ms));
async function main() {
  const webpack = require('next/dist/compiled/webpack/webpack').webpack;
  await new Promise((resolve, reject) => webpack({ mode: 'development', devtool: false,
    entry: path.join(__dirname, 'fixtures/light-containment-browser.ts'),
    output: { path: output, filename: 'test.js' },
    resolve: { extensions: ['.ts', '.tsx', '.js'], alias: { '@': root } },
    module: { rules: [{ test: /\.tsx?$/, use: path.join(__dirname, 'containment-test-loader.cjs') }] },
  }, (err, stats) => err || stats.hasErrors() ? reject(err || Error(stats.toString({ all: false, errors: true }))) : resolve()));
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', req.url === '/test.js' ? 'application/javascript' : 'text/html');
    res.end(req.url === '/test.js' ? fs.readFileSync(path.join(output, 'test.js')) : '<!doctype html><script src="/test.js"></script>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9247', '--no-first-run', '--disable-background-networking',
    ...(hardware ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--user-data-dir=' + path.join(output, 'browser'), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let socket;
  try {
    let version;
    for (let i = 0; i < 100; i++) { try { version = await (await fetch('http://127.0.0.1:9247/json/version')).json(); break; } catch { await delay(100); } }
    if (!version) throw Error('Test browser unavailable');
    socket = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const pending = new Map(); let sequence = 0;
    socket.onmessage = e => { const r = JSON.parse(e.data), p = pending.get(r.id); if (p) { pending.delete(r.id); clearTimeout(p.timer); r.error ? p.reject(Error(JSON.stringify(r.error))) : p.resolve(r.result); } };
    const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('Timeout: ' + method)); }, 180000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params, sessionId })); });
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    await call('Page.enable', {}, sessionId);
    await call('Page.navigate', { url: `http://127.0.0.1:${port}` }, sessionId);
    for (let i = 0; i < 150; i++) { const r = await call('Runtime.evaluate', { expression: 'typeof window.runContainmentTests', returnByValue: true }, sessionId); if (r.result.value === 'function') break; await delay(100); }
    const result = await call('Runtime.evaluate', { expression: 'window.runContainmentTests()', awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || JSON.stringify(result.exceptionDetails));
    fs.writeFileSync(path.join(output, hardware ? 'hardware-results.json' : 'results.json'), JSON.stringify(result.result.value, null, 2));
    console.log(JSON.stringify(result.result.value, null, 2));
    const shot = await call('Page.captureScreenshot', { format: 'png' }, sessionId);
    fs.writeFileSync(path.join(output, 'render.png'), Buffer.from(shot.data, 'base64'));
    await call('Browser.close');
  } finally { socket?.close(); chrome.kill(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
