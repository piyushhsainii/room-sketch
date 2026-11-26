import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const origin = process.env.ROOMSKETCH_UI_ORIGIN ?? 'http://localhost:3119'
const chromePath = process.env.CHROME_PATH ?? (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome')
const capturePrefix = process.argv.find(arg => arg.startsWith('--capture='))?.slice('--capture='.length)
const baseline = capturePrefix === 'before'
const exteriorOnly = process.argv.includes('--exterior-only')
const gamingOnly = process.argv.includes('--gaming-only')
const output = process.env.ROOMSKETCH_UI_OUTPUT ?? (gamingOnly ? 'artifacts/gaming-room-acceptance' : 'artifacts/interior-follow-up')
const debugPort = Number(process.env.ROOMSKETCH_UI_DEBUG_PORT ?? '9335')
const tempRoot = tmpdir()
const profile = await mkdtemp(join(tempRoot, 'roomsketch-ui-'))
const chrome = spawn(chromePath, ['--headless', '--no-first-run', '--disable-background-networking', '--disable-gpu-sandbox',
    '--enable-unsafe-swiftshader', '--use-angle=swiftshader', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: 'ignore', windowsHide: true })
let launchError
chrome.on('error', error => { launchError = error })

async function eventually(check, message) {
    for (let tries = 0; tries < 100; tries++) {
        const result = await check()
        if (result) return result
        await wait(300)
    }
    throw new Error(message)
}

let socket
try {
    const tab = await eventually(async () => {
        if (launchError) throw launchError
        try {
            const tabs = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(response => response.json())
            return tabs.find(candidate => candidate.type === 'page')
        } catch { return undefined }
    }, 'Chromium did not open its local test connection')
    socket = new WebSocket(tab.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true })
        socket.addEventListener('error', reject, { once: true })
    })
    const waiting = new Map()
    let sequence = 0
    socket.onmessage = event => {
        const message = JSON.parse(event.data)
        const pending = waiting.get(message.id)
        if (!pending) return
        waiting.delete(message.id)
        if (message.error) pending.reject(new Error(message.error.message))
        else pending.resolve(message.result)
    }
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        waiting.set(++sequence, { resolve, reject })
        socket.send(JSON.stringify({ id: sequence, method, params }))
    })
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Browser script failed')
        return result.result.value
    }
    const viewport = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }
    await send('Emulation.setDeviceMetricsOverride', viewport)

    async function open(parameters = {}, continuous = false) {
        const query = new URLSearchParams({ ...parameters, ...(continuous ? {} : { render: 'demand' }) })
        const url = `${origin}/qa-inspection?${query}`
        await send('Page.navigate', { url })
        await eventually(() => evaluate(`location.href === ${JSON.stringify(url)} && document.querySelectorAll('canvas').length === 2 &&
            !!document.querySelector('[aria-label="3D view mode"]')`).catch(() => false), `Editor did not mount for ${url}`)
        await wait(1200)
    }

    const button = label => `Array.from(document.querySelectorAll('button')).find(b =>
        (b.getAttribute('aria-label') ?? b.textContent.trim()).toLowerCase() === ${JSON.stringify(label.toLowerCase())})`
    async function tap(label, touch = false) {
        const hit = await evaluate(`(() => {
            const button = ${button(label)};
            const rect = button?.getBoundingClientRect();
            if (!rect?.width || !rect.height) return;
            return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        })()`)
        assert.ok(hit, `Visible button ${label}`)
        if (touch) {
            await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [hit] })
            await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } else {
            await clickPoint(hit)
        }
    }
    async function clickPoint(point) {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point })
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point })
    }
    async function pressed(label, value = true, attribute = 'aria-pressed') {
        await eventually(() => evaluate(`(${button(label)})?.getAttribute(${JSON.stringify(attribute)}) === ${JSON.stringify(String(value))}`),
            `Expected ${label} ${attribute}=${value}`)
    }
    async function key(key, code, windowsVirtualKeyCode, modifiers = 0) {
        for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers })
    }
    async function openFloorControls() {
        await evaluate(`Array.from(document.querySelectorAll('summary')).find(e => e.textContent.includes('Floors & camera')).click()`)
    }
    async function angle() {
        await openFloorControls()
        await eventually(() => evaluate(`!!(${button('3/4 view')})?.getClientRects().length`), '3/4 camera control is missing')
        await evaluate(`(${button('3/4 view')}).click()`)
        await wait(850)
        await openFloorControls()
    }
    async function capture(label, clip, prefix = capturePrefix) {
        if (!prefix) return
        await wait(600)
        const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip && { clip: { ...clip, scale: 1 } }) })
        await mkdir(output, { recursive: true })
        await writeFile(join(output, `${prefix}-${label}.png`), Buffer.from(data, 'base64'))
    }
    async function checkCleanLabels() {
        await evaluate(`(() => {
            const proto = CanvasRenderingContext2D.prototype;
            const originalClear = proto.clearRect, originalFill = proto.fillText;
            window.checkedLabels = [];
            proto.clearRect = function(...args) {
                if (this.canvas.isConnected) window.checkedLabels = [];
                return originalClear.apply(this, args);
            };
            proto.fillText = function(text, x, y, ...args) {
                if (this.canvas.isConnected) {
                    const m = this.measureText(text), p = this.getTransform().transformPoint({ x, y });
                    window.checkedLabels.push({ text, left: p.x - m.actualBoundingBoxLeft, right: p.x + m.actualBoundingBoxRight,
                        top: p.y - m.actualBoundingBoxAscent, bottom: p.y + m.actualBoundingBoxDescent });
                }
                return originalFill.call(this, text, x, y, ...args);
            };
        })()`)
        await tap('Detailed'); await pressed('Detailed')
        await tap('Clean'); await pressed('Clean')
        const labels = await eventually(() => evaluate(`window.checkedLabels?.some(label => label.text === 'Coffee Bar & Lounge') &&
            window.checkedLabels.some(label => label.text === 'Prep Kitchen') &&
            !window.checkedLabels.some(label => label.text.includes(' × ') && label.text.includes('m')) && window.checkedLabels`),
        'Clean plan did not draw a settled frame with both room labels')
        assert.ok(labels.every(a => !/Base Cabinet|Pendant Light|Reading Loft/i.test(a.text)),
            `Fixture or ghost labels leaked into Clean view: ${JSON.stringify(labels.map(a => a.text))}`)
        assert.ok(labels.every((a, index) => labels.slice(index + 1).every(b =>
            a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)), 'Clean plan label boxes overlap')
    }

    if (gamingOnly) {
        for (const gaming of ['before', 'after']) {
            await open({ gaming })
            await tap('Clean'); await pressed('Clean')
            await capture('editor-plan', { x: 0, y: 0, width: 776, height: 842 }, gaming)
            await tap('Cutaway'); await pressed('Cutaway'); await angle()
            await eventually(() => evaluate(`(() => {
                const gl = document.querySelectorAll('canvas')[1]?.getContext('webgl2')
                return gl && !gl.isContextLost()
            })()`), 'Gaming editor WebGL context was unavailable')
            await capture('editor-cutaway', { x: 776, y: 0, width: 664, height: 842 }, gaming)
        }
        console.log('Captured both gaming-room states in the editor.')
    } else if (exteriorOnly) {
        assert.ok(capturePrefix, 'Exterior capture requires --capture')
        await open({ multi: '1' })
        await tap('X-Ray'); await pressed('X-Ray')
        await angle()
        await tap('Exit X-Ray'); await pressed('Solid')
        await capture('exterior-two-floor')
        console.log('Captured the two-floor exterior.')
    } else {
        await open()
        if (!baseline) {
            await eventually(() => evaluate(`!!(${button('See inside · Try Cutaway')})`), 'First-use coachmark is missing')
            await tap('Dismiss view hint')
            await eventually(() => evaluate(`!(${button('See inside · Try Cutaway')})`), 'Coachmark did not dismiss')
            await key('v', 'KeyV', 86)
            // Fixed fixture viewport: the service counter sits at this point on the plan.
            await clickPoint({ x: 290, y: 259 })
            await eventually(() => evaluate(`!!(${button('Hide walls')})`), 'Selecting an interior object did not offer Hide walls')
            await tap('Hide walls'); await pressed('Cutaway')
            await tap('Solid'); await pressed('Solid')
            await clickPoint({ x: 124, y: 120 })
            await key('r', 'KeyR', 82)
        }
        await pressed('Solid')
        await tap('Cutaway'); await pressed('Cutaway'); await angle()
        await tap('Solid'); await pressed('Solid')
        await capture('exterior')
        await checkCleanLabels()
        await capture('clean-plan', { x: 0, y: 0, width: 776, height: 842 })
        await tap('Cutaway'); await pressed('Cutaway')
        await capture('cutaway')
        for (let i = 0; i < 4; i++) await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 1110, y: 465, deltaX: 0, deltaY: -112 })
        await capture('interior-lighting', { x: 776, y: 60, width: 664, height: 782 })
        await key('x', 'KeyX', 88); await pressed('X-Ray')
        await tap('Exit X-Ray'); await pressed('Solid')
        if (!baseline) {
            for (const [index, label] of ['Floor View', 'Properties', 'Scene', 'Sun & Lighting'].entries()) {
                const digit = index + 1
                assert.equal(await evaluate(`(${button(label)}).getAttribute('aria-keyshortcuts')`), `Alt+${digit}`)
                await key(String(digit), `Digit${digit}`, 49 + index, 1); await pressed(label, true, 'aria-expanded')
                await key(String(digit), `Digit${digit}`, 49 + index, 1); await pressed(label, false, 'aria-expanded')
            }
            await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
            await tap('Cutaway'); await pressed('Cutaway')
            assert.equal(await evaluate(`getComputedStyle(document.querySelector('[class*="inspection-fade"]')).animationName`), 'none')
            await send('Emulation.setEmulatedMedia', { features: [] })
        }

        await open({ multi: '1' })
        await checkCleanLabels()
        await tap('Cutaway', true); await pressed('Cutaway')
        await tap('X-Ray', true); await pressed('X-Ray')
        await angle()
        await capture('xray')
        await openFloorControls()
        await tap('Upper Floor'); await pressed('Upper Floor', false)
        await tap('Upper Floor'); await pressed('Upper Floor')
        await tap('Isolate active floor'); await pressed('Isolate active floor')
        assert.equal(await evaluate(`(${button('Upper Floor')}).disabled`), true)
        await pressed('Upper Floor', false)
        await tap('Isolate active floor'); await pressed('Isolate active floor', false)
        await pressed('Upper Floor')
        await tap('Exit X-Ray'); await pressed('Solid')

        if (capturePrefix) {
            for (const legacy of ['studio', 'office', 'roof']) {
                await open({ legacy })
                await tap('Cutaway'); await pressed('Cutaway'); await angle()
                await tap('Solid'); await pressed('Solid')
                await capture(`legacy-${legacy}`, { x: 776, y: 60, width: 664, height: 782 })
            }
        }

        if (process.argv.includes('--fps')) {
            const results = {}
            for (const quality of ['performance', 'balanced', 'high']) {
                await evaluate(`localStorage.setItem('roomsketch:scene-quality', '${quality}')`)
                await open({ multi: '1', sample: quality }, true)
                results[quality] = await evaluate(`new Promise(resolve => {
                    const canvas = document.querySelectorAll('canvas')[1];
                    const gl = canvas.getContext('webgl2');
                    if (!gl || gl.isContextLost()) return resolve(null);
                    let submissions = 0;
                    const methods = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
                    const originals = methods.map(name => [name, gl[name]]);
                    for (const [name, draw] of originals) {
                        gl[name] = function(...args) { submissions++; return draw.apply(this, args); };
                    }
                    let start, frames = 0, previous = 0;
                    function tick(now) {
                        start ??= now;
                        if (submissions !== previous) { frames++; previous = submissions; }
                        if (now - start >= 4000) {
                            for (const [name, original] of originals) gl[name] = original;
                            return resolve(frames > 0 && !gl.isContextLost() ? Math.round(frames * 1000 / (now - start) * 10) / 10 : null);
                        }
                        requestAnimationFrame(tick);
                    }
                    requestAnimationFrame(tick);
                })`)
            }
            await mkdir(output, { recursive: true })
            await writeFile(join(output, 'fps.json'), JSON.stringify({ renderer: 'Chromium SwiftShader', viewport, results }, null, 2) + '\n')
            console.log('Two-floor frames per second', results)
            assert.ok(Object.values(results).every(result => result !== null), 'A quality preset submitted no WebGL frames or lost its context')
        }
        console.log('Inspection UI passed on one and two floors, including keyboard, touch, isolation and Clean labels.')
    }
} finally {
    socket?.close()
    chrome.kill()
    await wait(500)
    if (dirname(profile) === tempRoot && basename(profile).startsWith('roomsketch-ui-')) {
        await rm(profile, { recursive: true, force: true, maxRetries: 8 }).catch(() => {})
    }
}
