import { setTimeout as delay } from 'node:timers/promises';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import type { ReviewView } from '@/components/workspace/lib/workspace-review-views';

const PAGE = '/internal/workspace-review';
const MAX_JPEG_BYTES = 180 * 1024;
const VIEWPORT = { width: 900, height: 620, deviceScaleFactor: 1, mobile: false };
let rendering = false;

export function editorReviewConfig() {
  if (process.env.MCP_WEBGL_REVIEW !== 'true') return;
  try {
    const browser = new URL(process.env.MCP_WEBGL_BROWSER_WS ?? '');
    const app = new URL(process.env.MCP_WEBGL_APP_ORIGIN ?? '');
    const loopback = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!(browser.protocol === 'wss:' || (browser.protocol === 'ws:' && loopback(browser)))) return;
    if (!(app.protocol === 'https:' || (app.protocol === 'http:' && loopback(app)))) return;
    if (app.username || app.password || browser.username || browser.password) return;
    return { browser, origin: app.origin };
  } catch { return undefined; }
}

export function editorReviewTimeout() {
  const requested = Number(process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS);
  return Number.isFinite(requested) && requested > 0 ? Math.min(60_000, Math.max(5_000, requested)) : 21_000;
}

type Reply = { id?: number; error?: unknown; result?: unknown; method?: string; sessionId?: string;
  params?: { requestId: string; request: { url: string } } };

async function connect(url: URL, signal: AbortSignal, origin: string) {
  const socket = new WebSocket(url);
  const errors: string[] = [];
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let sequence = 0;
  const failure = () => new Error('The workspace renderer disconnected or timed out.');
  function finish() {
    for (const task of waiting.values()) task.reject(failure());
    waiting.clear();
  }
  const call = async <T = unknown>(method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      if (signal.aborted || socket.readyState !== WebSocket.OPEN) return reject(failure());
      const id = ++sequence;
      waiting.set(id, { resolve: value => resolve(value as T), reject });
      try { socket.send(JSON.stringify({ id, method, params, sessionId })); }
      catch { waiting.delete(id); reject(failure()); }
    });
  socket.addEventListener('message', event => {
    let message: Reply;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.method === 'Runtime.exceptionThrown') {
      const details = (message.params as unknown as { exceptionDetails?: { text?: string; exception?: { description?: string } } })?.exceptionDetails;
      if (errors.length < 4) errors.push((details?.exception?.description ?? details?.text ?? 'Editor runtime error').slice(0, 500));
    }
    if (message.id !== undefined) {
      const task = waiting.get(message.id);
      if (!task) return;
      waiting.delete(message.id);
      if (message.error) task.reject(new Error('The renderer rejected a command.'));
      else task.resolve(message.result);
    } else if (message.method === 'Fetch.requestPaused' && message.params) {
      const { requestId, request } = message.params;
      const url = URL.parse(request.url);
      const allowed = url?.origin === origin && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/_vercel/');
      void call(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest',
        allowed ? { requestId } : { requestId, errorReason: 'BlockedByClient' }, message.sessionId).catch(() => {});
    }
  });
  socket.addEventListener('close', finish);
  signal.addEventListener('abort', () => { finish(); socket.close(); }, { once: true });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(failure()), { once: true });
    socket.addEventListener('close', () => reject(failure()), { once: true });
    signal.addEventListener('abort', () => reject(failure()), { once: true });
  });
  return { call, errors, close: () => socket.close() };
}

type AssetEvidence = { pending: number; fallbacks: { asset: string; kind: string }[] };

export async function renderEditorReview(document: DesignDocument, floor: string, views: ReviewView[]) {
  const config = editorReviewConfig();
  if (!config) throw new McpToolError('unavailable', 'The editor renderer is not configured. Use the schematic preview or open the editor.');
  if (rendering) throw new McpToolError('unavailable', 'The editor renderer is busy. Retry shortly.');
  rendering = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), editorReviewTimeout());
  const signal = controller.signal;
  let browser: Awaited<ReturnType<typeof connect>> | undefined;
  let phase = 'browser_connection';
  let pageStatus: unknown;
  try {
    const connection = await connect(config.browser, signal, config.origin);
    browser = connection;
    const { browserContextId } = await connection.call<{ browserContextId: string }>('Target.createBrowserContext', { disposeOnDetach: true });
    const { targetId } = await connection.call<{ targetId: string }>('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await connection.call<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const page = <T = unknown>(method: string, params: Record<string, unknown> = {}) => connection.call<T>(method, params, sessionId);
    await page('Runtime.enable');
    const evaluate = async <T>(expression: string) => {
      const result = await page<{ result?: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error('The editor failed to render the workspace.');
      return result.result?.value;
    };
    const until = async <T>(check: () => Promise<T | undefined | false>) => {
      while (!signal.aborted) {
        const value = await check();
        if (value) return value;
        await delay(120, undefined, { signal });
      }
      throw new Error('The editor renderer timed out.');
    };
    await page('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await page('Emulation.setDeviceMetricsOverride', VIEWPORT);
    const uri = config.origin + PAGE;
    phase = 'editor_page_ready';
    await page('Page.navigate', { url: uri });
    await until(() => evaluate<boolean>('location.href === ' + JSON.stringify(uri) + ' && !!window.roomSketchReview'));
    const images: { type: 'image'; mimeType: 'image/jpeg'; data: string }[] = [];
    const evidence: { view: ReviewView; content_index: number; assets: AssetEvidence }[] = [];
    for (const view of new Set(views)) {
      phase = 'scene_ready:' + view;
      if (!(await evaluate<boolean>('location.href === ' + JSON.stringify(uri)))) throw new Error('Unexpected editor destination.');
      await evaluate('window.roomSketchReview.load(' + JSON.stringify({ document, floor, view }) + ')');
      await until(async () => {
        pageStatus = await evaluate('({ ready: window.roomSketchReview.ready(), canvases: document.querySelectorAll("canvas").length, message: document.body.innerText.slice(0,300) })');
        return (pageStatus as { ready?: boolean })?.ready;
      });
      phase = 'assets_ready:' + view;
      const assets = await until(() => evaluate<AssetEvidence>('window.roomSketchReview.assets()'));
      const remaining = assets.pending ? await until(async () => {
        const current = await evaluate<AssetEvidence>('window.roomSketchReview.assets()');
        return current && current.pending === 0 ? current : undefined;
      }) : assets;
      phase = 'capture:' + view;
      // A change in light topology can defer the first draw even after assets
      // settle. Poll using the same deadline as the rest of this review.
      const image = await until(() => evaluate<string>('window.roomSketchReview.capture()'));
      const header = 'data:image/jpeg;base64,';
      const data = image?.startsWith(header) ? image.slice(header.length) : '';
      if (!data || Buffer.byteLength(data, 'base64') > MAX_JPEG_BYTES)
        throw new Error('The editor capture was empty or exceeded the response limit.');
      images.push({ type: 'image', mimeType: 'image/jpeg', data });
      evidence.push({ view, content_index: images.length, assets: remaining });
    }
    return { images, evidence };
  } catch {
    throw new McpToolError('unavailable', 'The editor could not finish the capture. Retry with one view or use the schematic preview.',
      { phase, timed_out: signal.aborted, editor_errors: browser?.errors ?? [], page_status: pageStatus });
  } finally {
    clearTimeout(timeout);
    controller.abort();
    browser?.close();
    rendering = false;
  }
}
