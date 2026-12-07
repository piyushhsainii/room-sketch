import { PerspectiveCamera, Vector3 } from 'three'
let mockState: any, mockFrame: () => void, mockEffect: () => (() => void) | undefined
jest.mock('react', () => ({ ...jest.requireActual('react'), useRef: (value: unknown) => ({ current: value }),
    useEffect: (effect: () => (() => void) | undefined) => { mockEffect = effect } }))
jest.mock('@react-three/fiber', () => ({ useThree: (selector: (state: unknown) => unknown) => selector(mockState),
    useFrame: (frame: () => void) => { mockFrame = frame } }))
import { SmoothOrbitZoom, cancelSmoothOrbitZoom } from '../SmoothOrbitZoom'

function fixture(reduced = false) {
    const element = Object.assign(new EventTarget(), { clientHeight: 800 })
    const camera = new PerspectiveCamera(); camera.position.set(0, 0, 10)
    const controls = { object: camera, target: new Vector3(), domElement: element, enabled: true, enableZoom: true,
        minDistance: 1, maxDistance: 100, zoomSpeed: 1, dispatchEvent: jest.fn(), update: jest.fn() }
    mockState = { controls, invalidate: jest.fn() }
    Object.defineProperty(globalThis, 'window', { configurable: true, value: Object.assign(new EventTarget(), {
        matchMedia: () => ({ matches: reduced }),
    }) })
    SmoothOrbitZoom(); const cleanup = mockEffect()
    const wheel = (deltaY: number) => {
        const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0 })
        element.dispatchEvent(event); return event
    }
    const tick = (milliseconds: number) => { jest.advanceTimersByTime(milliseconds); mockFrame() }
    return { controls, camera, wheel, tick, cleanup, element }
}
beforeEach(() => jest.useFakeTimers())
afterEach(() => { jest.useRealTimers(); Reflect.deleteProperty(globalThis, 'window') })

test('idle demand frames start smoothly, invalidate through settling, then stop', () => {
    const f = fixture(); jest.advanceTimersByTime(10000)
    expect(f.wheel(-100).defaultPrevented).toBe(true)
    expect(f.camera.position.z).toBe(10)
    f.tick(16); expect(f.camera.position.z).toBeLessThan(10); expect(f.camera.position.z).toBeGreaterThan(9.5)
    for (let i = 0; i < 30; i++) f.tick(16)
    const renders = mockState.invalidate.mock.calls.length
    f.tick(16); expect(mockState.invalidate).toHaveBeenCalledTimes(renders)
    expect(f.controls.dispatchEvent.mock.calls.map(c => c[0].type)).toEqual(['start', 'end'])
    f.cleanup?.()
})

test('presets, pointer gestures and disabled controls stop pending zoom', () => {
    const f = fixture(); f.wheel(-100); cancelSmoothOrbitZoom(f.controls as any); f.tick(16)
    expect(f.camera.position.z).toBe(10)
    f.wheel(-100); f.element.dispatchEvent(new Event('pointerdown')); f.tick(16)
    expect(f.camera.position.z).toBe(10)
    f.controls.enabled = false; expect(f.wheel(-100).defaultPrevented).toBe(false)
    f.cleanup?.()
})

test('reduced motion applies the target in one rendered frame', () => {
    const f = fixture(true); f.wheel(-100); f.tick(16)
    expect(f.camera.position.z).toBeCloseTo(10 * Math.exp(-.12), 6)
    const distance = f.camera.position.z; f.tick(16); expect(f.camera.position.z).toBe(distance)
    f.cleanup?.()
})
