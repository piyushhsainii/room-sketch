import * as T from 'three'
import { FixtureContainmentRuntime } from '../../components/workspace/lib/lights/containment-shader'
import { resolveLightContainment, UNCONTAINED } from '../../components/workspace/lib/lights/light-containment'

const fp = { rooms: [{ id: 'a', x: 0, z: 0, width: 4, depth: 4 }], roomHeight: 3, furniture: [], lineNodes: [], lineSegments: [] } as any
const fixture = { id: 'light', type: 'ceiling_pendant', x: 2, z: 2, heightOffset: 2, scale: 1, intensity: 3 } as any

async function run() {
    const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
    renderer.setSize(640, 400); document.body.appendChild(renderer.domElement)
    const errors: string[] = []
    renderer.debug.onShaderError = (_gl, _program, vertex, fragment) => {
        errors.push(renderer.getContext().getShaderInfoLog(vertex) ?? '', renderer.getContext().getShaderInfoLog(fragment) ?? '')
    }
    const camera = new T.OrthographicCamera(-4, 4, 2.5, -2.5, .1, 30)
    camera.position.set(4, 10, 2); camera.up.set(0, 0, -1); camera.lookAt(4, 0, 2); camera.updateMatrixWorld()
    const target = new T.WebGLRenderTarget(640, 400)
    const results: Record<string, unknown> = {}
    function setup(contained: boolean, metalness = 0, count = 1, wallOnly = false, spot = false, distributed = false) {
        const scene = new T.Scene(), runtime = new FixtureContainmentRuntime()
        scene.background = new T.Color('black')
        const material = new T.MeshStandardMaterial({ color: 'white', roughness: .4, metalness })
        const floor = new T.InstancedMesh(new T.PlaneGeometry(8, 4).rotateX(-Math.PI / 2), material, 1)
        floor.setMatrixAt(0, new T.Matrix4().makeTranslation(4, 0, 2)); scene.add(floor)
        const wall = new T.Mesh(new T.BoxGeometry(.15, 3, 4), material)
        wall.position.set(3.925, 1.5, 2); scene.add(wall)
        for (let i = 0; i < count; i++) {
            const owner = new T.Group()
            const columns = 4, rows = count / columns, cellX = i % columns * 2, cellZ = Math.floor(i / columns) * 4 / rows
            const d = distributed ? { bounds: [cellX, cellX + 2, cellZ, cellZ + 4 / rows], heights: [-.03, 3], plane: [0, 0, 1] }
                : wallOnly ? { ...UNCONTAINED, plane: [-1, 0, 3.925] } : resolveLightContainment(fixture, fp)
            owner.userData.fixtureContainment = d
            const light = spot ? new T.SpotLight('white', 200 / count, 12, 1.4, .1, 2) : new T.PointLight('white', 200 / count, 12, 2)
            light.position.set(distributed ? cellX + 1 : 2 + (i % 4) * .01, 2, distributed ? cellZ + 2 / rows : 2)
            owner.add(light); scene.add(owner)
            if (light instanceof T.SpotLight) { light.target.position.set(4, 0, 2); scene.add(light.target) }
        }
        if (contained) runtime.prepare(scene)
        const draw = () => { if (contained) runtime.sync(scene, camera); renderer.render(scene, camera) }
        return { scene, runtime, draw }
    }
    function pixel(x: number, z: number) {
        const p = new T.Vector3(x, 0, z).project(camera), bytes = new Uint8Array(4)
        renderer.readRenderTargetPixels(target, Math.floor((p.x * .5 + .5) * 640), Math.floor((p.y * .5 + .5) * 400), 1, 1, bytes)
        return [...bytes.slice(0, 3)]
    }
    for (const [name, metalness, wallOnly, spot] of [['diffuse', 0, false, false], ['specular', 1, false, false], ['wall-plane', 0, true, false], ['spot', 0, false, true]] as const) {
        const samples: Record<string, unknown> = {}
        for (const contained of [false, true]) {
            const test = setup(contained, metalness, 1, wallOnly, spot)
            renderer.setRenderTarget(target); test.draw()
            const near = pixel(2, 2), beyondWall = pixel(4.6, 2)
            samples[contained ? 'contained' : 'baseline'] = { near, beyondWall }
            if (Math.max(...near) === 0) throw new Error(`${name}: source room unexpectedly dark`)
            if (contained && Math.max(...beyondWall) !== 0) throw new Error(`${name}: light leaked through wall: ${beyondWall}`)
            if (!contained && Math.max(...beyondWall) < 2) throw new Error(`${name}: baseline did not demonstrate leakage`)
        }
        results[name] = samples
    }
    // Force a pixel read after EACH measured frame. Chrome can otherwise defer
    // or coalesce default-framebuffer work, making gl.finish-only timings bogus.
    renderer.setRenderTarget(target)
    const readback = new Uint8Array(4)
    const completeFrame = () => renderer.readRenderTargetPixels(target, 320, 200, 1, 1, readback)
    const benchmark: unknown[] = []
    for (const distributed of [false, true]) for (const count of [8, 16, 32]) {
        // Alternate ordering to reduce systematic warm-up/thermal bias.
        const cases = [setup(false, 0, count, false, false, distributed), setup(true, 0, count, false, false, distributed)]
        for (const c of cases) { for (let i = 0; i < 12; i++) { c.draw(); completeFrame() } }
        const timings: number[][] = [[], []], cpu: number[][] = [[], []]
        for (let round = 0; round < 6; round++) {
            for (const index of round % 2 ? [1, 0] : [0, 1]) {
                const c = cases[index], start = performance.now()
                let submitted = 0
                for (let i = 0; i < 10; i++) {
                    const submitStart = performance.now()
                    if (index) c.runtime.prepare(c.scene)
                    c.draw(); submitted += performance.now() - submitStart
                    completeFrame()
                }
                cpu[index].push(submitted / 10)
                timings[index].push((performance.now() - start) / 10)
            }
            await new Promise(resolve => setTimeout(resolve, 0))
        }
        const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
        benchmark.push({ scenario: distributed ? 'distributed rooms' : 'all lights in one room', lights: count, baseline_ms: median(timings[0]), contained_ms: median(timings[1]), baseline_submit_ms: median(cpu[0]), contained_submit_ms: median(cpu[1]),
            draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, shadows: renderer.shadowMap.enabled, programs: renderer.info.programs?.length })
    }
    const stress = setup(true, 0, 32)
    const stressMaterial = new T.MeshStandardMaterial()
    for (let i = 0; i < 1000; i++) stress.scene.add(new T.Mesh(undefined, stressMaterial))
    stress.runtime.prepare(stress.scene)
    const cpuStart = performance.now()
    for (let i = 0; i < 300; i++) { stress.runtime.prepare(stress.scene); stress.runtime.sync(stress.scene, camera) }
    const containment_cpu_ms_1000_meshes_32_lights = (performance.now() - cpuStart) / 300
    // Uniform-only power and containment edits must not compile another program.
    const stable = setup(true), owner = stable.scene.children.find(object => object.userData.fixtureContainment)!
    stable.draw(); completeFrame()
    const programsBefore = renderer.info.programs?.length
    ;(owner.children[0] as T.PointLight).intensity = 0
    owner.userData.fixtureContainment = { ...UNCONTAINED }
    stable.draw(); completeFrame()
    if (renderer.info.programs?.length !== programsBefore) throw new Error('Power/room edit recompiled a shader')
    renderer.setRenderTarget(null); stable.draw()
    if (errors.length) throw new Error(errors.join('\n'))
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info')
    return { pixels: results, benchmark, containment_cpu_ms_1000_meshes_32_lights, uniform_edits_recompile: false,
        timing_method: 'Median of 6 batches of 10 frames, alternating A/B order, synchronous 1-pixel readback per frame; includes readback overhead. Completed-frame wall-clock times, not GPU timer queries; see renderer for backend.',
        shader_errors: errors, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), size: [640, 400] }
}
;(window as any).runContainmentTests = run
