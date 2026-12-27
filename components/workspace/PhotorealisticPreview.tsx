'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker'
import { PhysicalCamera, ProceduralEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer'
import { normalizeLens } from './lib/camera-lens'
import { createTraceDisplay } from './lib/trace-display'
import { interiorView } from './lib/window-distance'
import { traceParts } from './lib/trace-materials'
import type { Scene3DHandle } from './3DScene'

type Source = ReturnType<Scene3DHandle['pathTracingSource']>
const previewSamples = 48
const settleDelay = 240

function matrixChanged(previous: THREE.Matrix4, next: THREE.Matrix4) {
    return previous.elements.some((value, i) => Math.abs(value - next.elements[i]) > 0.00001)
}

function makeEnvironment() {
    const environment = new ProceduralEquirectTexture(256, 128)
    const ground = new THREE.Color('#807568')
    const horizon = new THREE.Color('#e5e0d8')
    const sky = new THREE.Color('#a5c7ee')
    const cool = new THREE.Color('#dbeaff')
    const warm = new THREE.Color('#ffefd9')
    const highlight = new THREE.Color()
    const direction = new THREE.Vector3()
    const key = new THREE.Vector3(0.45, 0.75, 0.5).normalize()
    const fill = new THREE.Vector3(-0.84, 0.43, -0.3).normalize()
    environment.generationCallback = (polar, _uv, _resolution, color) => {
        direction.setFromSpherical(polar)
        color.copy(horizon).lerp(direction.y < 0 ? ground : sky, Math.abs(direction.y))
        color.add(highlight.copy(cool).multiplyScalar(2.2 * Math.max(0, direction.dot(key)) ** 35))
        color.add(highlight.copy(warm).multiplyScalar(0.75 * Math.max(0, direction.dot(fill)) ** 20))
    }
    environment.update()
    return environment
}

function syncAperture(camera: THREE.PerspectiveCamera, source: THREE.PerspectiveCamera) {
    if (!(camera instanceof PhysicalCamera)) return
    const { focusM } = normalizeLens(source.userData.roomSketchLens)
    camera.focusDistance = focusM ?? 10
    camera.fStop = focusM ? 2.8 : Infinity
    camera.anamorphicRatio = 1
    camera.apertureBlades = 0
    camera.apertureRotation = 0
}

function makeScene({ world, model, stage, camera }: Source, environment: THREE.Texture) {
    const scene = new THREE.Scene()
    const sources: THREE.Object3D[] = []
    const materials = new Map<THREE.Material, THREE.Material>()
    function cloneMaterial(material: THREE.Material) {
        const values = material.userData.pathTracingGlass
        const existing = materials.get(material)
        if (existing) return existing
        const restored = material.clone()
        if (values && restored instanceof THREE.MeshPhysicalMaterial) restored.setValues(values)
        materials.set(material, restored)
        return restored
    }
    world.updateMatrixWorld(true)
    scene.background = world.background instanceof THREE.Color ? world.background.clone() : new THREE.Color('#e5e5e5')
    scene.environment = environment
    scene.environmentIntensity = 0.45
    const distance = world.children.find(child => child.userData.windowDistance)
    if (distance && interiorView(distance.userData.windowDistance, camera)) {
        scene.background = environment
        scene.backgroundIntensity = 1.6
    }

    model?.traverseVisible(object => {
        if (object instanceof THREE.Mesh && object.renderOrder < 100 && !object.userData.workspaceTransformGuide &&
            !object.userData.workspaceIgnorePicking &&
            (Array.isArray(object.material) ? object.material : [object.material]).every(material =>
                material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)) sources.push(...traceParts(object))
    })
    if (stage) sources.push(...traceParts(stage))
    world.traverseVisible(object => {
        if (object.userData.previewDaylight) return
        if (object instanceof THREE.DirectionalLight || object instanceof THREE.PointLight ||
            object instanceof THREE.SpotLight || object instanceof THREE.RectAreaLight) sources.push(object)
    })

    for (const object of sources) {
        const copy = object.clone(false)
        object.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
        if (copy instanceof THREE.Mesh) {
            copy.material = Array.isArray(copy.material) ? copy.material.map(cloneMaterial) : cloneMaterial(copy.material)
        }
        if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight) {
            const light = copy as THREE.DirectionalLight | THREE.SpotLight
            object.target.getWorldPosition(light.target.position)
            scene.add(light.target)
        }
        scene.add(copy)
    }
    return { scene, materials }
}


export default function PhotorealisticPreview({ sceneRef, revision, loadingAssets, onExit }: {
    sceneRef: RefObject<Scene3DHandle | null>
    revision: readonly unknown[]
    loadingAssets: boolean
    onExit?: () => void
}) {
    const host = useRef<HTMLDivElement>(null)
    const [cinematic, setCinematic] = useState(false)
    const [quick, setQuick] = useState(false)
    const quickRequested = useRef(false)
    const samples = cinematic ? (quick ? 128 : 384) : 192
    const requestedCinematic = useRef(false)
    const assetsPending = useRef(loadingAssets)
    useEffect(() => { assetsPending.current = loadingAssets }, [loadingAssets])
    const [progress, setProgress] = useState<number | null>(null)
    const [status, setStatus] = useState('Preparing path tracing...')

    useEffect(() => {
        let renderer: THREE.WebGLRenderer | undefined
        let gl: WebGL2RenderingContext | undefined
        let tracer: WebGLPathTracer | undefined
        let worker: (GenerateMeshBVHWorker & { dispose(): void }) | undefined
        let environment: ProceduralEquirectTexture | undefined
        let display: ReturnType<typeof createTraceDisplay> | undefined
        let materials: Map<THREE.Material, THREE.Material> | undefined
        let frame = 0
        let released = false
        let fence: WebGLSync | null = null
        let camera: THREE.PerspectiveCamera | undefined
        let width = 0
        let height = 0
        let settled = false
        let lastMotion = 0
        let navigating = false
        const activePointers = new Set<number>()
        const viewport = host.current?.parentElement
        const observedWorld = new THREE.Matrix4()
        const observedProjection = new THREE.Matrix4()
        let observedCamera = false
        let displayedSamples = 0
        let reportedSamples = -1
        let lastStatus = ''
        let finalQuality: boolean | undefined
        let firstSampleAt = 0
        const worldMatrix = new THREE.Matrix4()
        const projectionMatrix = new THREE.Matrix4()

        function report(message: string) {
            if (lastStatus === message) return
            lastStatus = message
            setStatus(message)
        }

        function giveCameraPriority() {
            lastMotion = performance.now()
            if (navigating) return
            navigating = true
            if (renderer) renderer.domElement.style.visibility = 'hidden'
            setProgress(null)
            report('Tracing resumes when you stop')
        }

        function onPointerDown(event: PointerEvent) {
            if (!(event.target instanceof HTMLCanvasElement) || event.button > 2) return
            activePointers.add(event.pointerId)
            giveCameraPriority()
        }

        function onPointerEnd(event: PointerEvent) {
            if (activePointers.delete(event.pointerId)) giveCameraPriority()
        }

        function onWheel(event: WheelEvent) {
            if (event.target instanceof HTMLCanvasElement) giveCameraPriority()
        }

        function onBlur() {
            if (activePointers.size === 0) return
            activePointers.clear()
            giveCameraPriority()
        }

        viewport?.addEventListener('pointerdown', onPointerDown, true)
        viewport?.addEventListener('wheel', onWheel, { capture: true, passive: true })
        window.addEventListener('pointerup', onPointerEnd, true)
        window.addEventListener('pointercancel', onPointerEnd, true)
        window.addEventListener('blur', onBlur)

        function release() {
            if (released) return
            released = true
            cancelAnimationFrame(frame)
            viewport?.removeEventListener('pointerdown', onPointerDown, true)
            viewport?.removeEventListener('wheel', onWheel, true)
            window.removeEventListener('pointerup', onPointerEnd, true)
            window.removeEventListener('pointercancel', onPointerEnd, true)
            window.removeEventListener('blur', onBlur)
            if (fence) gl?.deleteSync(fence)
            renderer?.domElement.removeEventListener('webglcontextlost', onLost)
            renderer?.domElement.remove()
            worker?.dispose()
            tracer?.dispose()
            display?.dispose()
            materials?.forEach(material => material.dispose())
            environment?.dispose()
            renderer?.dispose()
            renderer?.forceContextLoss()
        }

        function fail(message: string) {
            if (released) return
            release()
            setProgress(null)
            report(message)
        }

        function onLost(event: Event) {
            event.preventDefault()
            fail('Path tracing stopped. Standard preview is active.')
        }

        function tick() {
            if (released || !renderer || !tracer || !gl || !camera) return
            frame = requestAnimationFrame(tick)
            if (document.hidden) return
            try {
                const source = sceneRef.current?.pathTracingSource()
                if (!source) return
                source.camera.updateWorldMatrix(true, false)
                if (!observedCamera || matrixChanged(observedWorld, source.camera.matrixWorld) ||
                    matrixChanged(observedProjection, source.camera.projectionMatrix)) {
                    observedWorld.copy(source.camera.matrixWorld)
                    observedProjection.copy(source.camera.projectionMatrix)
                    if (observedCamera) giveCameraPriority()
                    observedCamera = true
                }
                // Keep the responsive raster view in control. Even reprojection
                // would submit depth and fullscreen passes on the same GPU.
                if (activePointers.size || performance.now() - lastMotion < settleDelay && navigating) return

                if (fence) {
                    const result = gl.clientWaitSync(fence, 0, 0)
                    if (result === gl.TIMEOUT_EXPIRED) return
                    if (result === gl.WAIT_FAILED) throw new Error('GPU work did not finish')
                    gl.deleteSync(fence)
                    fence = null
                }

                // Switch refinement settings only after the previous tile
                // completes. Keep the WebGL context, BVH and texture atlas.
                const qualityChanged = finalQuality !== requestedCinematic.current
                if (qualityChanged) {
                    finalQuality = requestedCinematic.current
                    tracer.tiles.setScalar(finalQuality ? 4 : 8)
                    tracer.bounces = finalQuality ? 7 : 4
                    tracer.transmissiveBounces = finalQuality ? 8 : 4
                    renderer.domElement.style.visibility = 'hidden'
                }
                const maxEdge = finalQuality ? 1920 : 1080
                const fast = finalQuality && quickRequested.current
                const samples = finalQuality ? (fast ? 128 : 384) : 192
                if (settled && displayedSamples < samples) settled = false
                const aspect = source.camera.aspect
                const nextWidth = Math.max(1, Math.round(maxEdge * Math.min(1, aspect)))
                const nextHeight = Math.max(1, Math.round(maxEdge * Math.min(1, 1 / aspect)))
                const resized = nextWidth !== width || nextHeight !== height
                const changed = qualityChanged || resized || matrixChanged(worldMatrix, source.camera.matrixWorld) ||
                    matrixChanged(projectionMatrix, source.camera.projectionMatrix)
                if (changed) {
                    worldMatrix.copy(source.camera.matrixWorld)
                    projectionMatrix.copy(source.camera.projectionMatrix)
                    camera.copy(source.camera, false)
                    syncAperture(camera, source.camera)
                    worldMatrix.decompose(camera.position, camera.quaternion, camera.scale)
                    camera.updateMatrixWorld(true)
                    if (resized) {
                        width = nextWidth
                        height = nextHeight
                        renderer.setSize(width, height, false)
                        display?.resize(width, height)
                    }
                }

                const wasNavigating = navigating
                navigating = false
                if (changed) {
                    firstSampleAt = 0
                    tracer.updateCamera()
                    settled = false
                    displayedSamples = 0
                    reportedSamples = -1
                } else if (wasNavigating && displayedSamples > 0) {
                    renderer.domElement.style.visibility = 'visible'
                    reportedSamples = -1
                }
                if (settled) {
                    if (wasNavigating) {
                        setProgress(samples)
                        report('Refinement complete')
                    }
                    return
                }

                tracer.renderSample()
                const count = Math.min(samples, Math.floor(tracer.samples + 0.00001))
                if (count !== reportedSamples) {
                    reportedSamples = count
                    setProgress(count)
                    if (count === 1) firstSampleAt = performance.now()
                    const remaining = count >= 4 && firstSampleAt ?
                        (performance.now()-firstSampleAt) * (samples-count) / (count-1) : 0
                    const estimate = remaining > 60000 ? ' · about ' + Math.ceil(remaining/60000) + ' min left' : ''
                    report(count === samples ? 'Refinement complete' :
                        (count >= previewSamples ? 'Refining details' : 'Refining lighting') + estimate)
                }
                const refreshEvery = count < previewSamples ? 4 : 12
                if (display && count > 0 && (displayedSamples === 0 ||
                    count - displayedSamples >= refreshEvery || count === previewSamples || count === samples)) {
                    display.present(camera, tracer.target, count, false, fast && count === samples)
                    renderer.domElement.style.visibility = 'visible'
                    displayedSamples = count
                } else if (changed && !resized && display) {
                    if (display.reproject(camera)) renderer.domElement.style.visibility = 'visible'
                }
                settled = count === samples

                // Keep one submission in flight so camera controls can share the GPU.
                fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
                if (!fence) throw new Error('GPU fence unavailable')
                gl.flush()
            } catch {
                fail('Path tracing stopped. Standard preview is active.')
            }
        }

        async function start() {
            const source = sceneRef.current?.pathTracingSource()
            const element = host.current
            if (released || !element) return
            if (!source?.model || assetsPending.current) {
                frame = requestAnimationFrame(() => void start())
                return
            }
            try {
                camera = new PhysicalCamera()
                camera.copy(source.camera, false)
                syncAperture(camera, source.camera)
                source.camera.getWorldPosition(camera.position)
                source.camera.getWorldQuaternion(camera.quaternion)
                camera.updateMatrixWorld()
                const canvas = document.createElement('canvas')
                gl = canvas.getContext('webgl2', { alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }) ?? undefined
                if (!gl) {
                    fail('Photorealistic rendering is unavailable on this device.')
                    return
                }
                renderer = new THREE.WebGLRenderer({ canvas, context: gl })
                renderer.domElement.addEventListener('webglcontextlost', onLost)
                renderer.debug.onShaderError = (context, program, vertex, fragment) => {
                    console.error('Path tracing shader compilation failed', context.getProgramInfoLog(program),
                        context.getShaderInfoLog(vertex), context.getShaderInfoLog(fragment))
                    // Allow the WebGL call to unwind before releasing its context.
                    queueMicrotask(() => fail('This GPU could not compile the photorealistic renderer.'))
                }
                if (!renderer.extensions.has('EXT_color_buffer_float') || !renderer.extensions.has('OES_texture_float_linear')) {
                    fail('Photorealistic rendering is unavailable on this device.')
                    return
                }
                renderer.toneMapping = THREE.ACESFilmicToneMapping
                canvas.className = 'block size-full'
                canvas.style.visibility = 'hidden'
                element.appendChild(canvas)

                environment = makeEnvironment()
                const snapshot = makeScene(source, environment)
                materials = snapshot.materials
                worker = new GenerateMeshBVHWorker() as GenerateMeshBVHWorker & { dispose(): void }
                tracer = new WebGLPathTracer(renderer)
                tracer.setBVHWorker(worker)
                tracer.textureSize.set(512, 512)
                tracer.filterGlossyFactor = 0.25
                tracer.rasterizeScene = false
                tracer.dynamicLowRes = false
                tracer.renderToCanvas = false
                tracer.renderDelay = 0
                display = createTraceDisplay(renderer, snapshot.scene)
                await tracer.setSceneAsync(snapshot.scene, camera)
                if (!released) frame = requestAnimationFrame(tick)
            } catch {
                fail('This scene could not be prepared for photorealistic rendering.')
            }
        }

        report('Preparing path tracing...')
        setProgress(null)
        const buildTimer = window.setTimeout(() => void start(), 150)
        return () => {
            window.clearTimeout(buildTimer)
            release()
        }
    }, [revision, sceneRef])

    return <>
        <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />
        <div className="absolute right-3 top-3 z-20 flex max-w-[calc(100%-8rem)] flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs shadow-md">
            <div className="grid gap-1">
                <span role="status">{status}</span>
                {progress !== null && <span className="tabular-nums text-neutral-600">{progress} / {samples} samples</span>}
                {progress !== null && <progress aria-label="Path tracing sample progress" value={progress} max={samples}
                    className="h-1.5 w-full accent-indigo-700" />}
            </div>
            <label className="flex items-center gap-1" title="Restarts tracing with seven bounces. Takes longer and uses more GPU memory.">
                <input type="checkbox" checked={cinematic} onChange={event => {
                    requestedCinematic.current = event.target.checked
                    setProgress(null)
                    setCinematic(event.target.checked)
                }} />
                Cinematic · 1920 px · {quick ? 128 : 384} samples
            </label>
            {cinematic && <label className="flex items-center gap-1" title="Stop at 128 samples with edge-aware filtering. Uncheck to continue to 384.">
                <input type="checkbox" checked={quick} disabled={!quick && (progress ?? 0) >= 128}
                    onChange={event => {
                        quickRequested.current = event.target.checked
                        setQuick(event.target.checked)
                    }} />
                Fast denoise
            </label>}
            <button type="button" disabled={!progress} className="rounded-lg border border-neutral-200 px-3 py-1.5 disabled:opacity-50" onClick={() => {
                const canvas = host.current?.querySelector('canvas')
                if (!canvas || canvas.style.visibility !== 'visible') return
                canvas.toBlob(async blob => {
                    if (!blob) return
                    const { downloadPNG } = await import('./lib/presentation-export')
                    downloadPNG(blob, (cinematic ? 'RoomSketch-cinematic-' : 'RoomSketch-traced-') + canvas.width + 'x' + canvas.height)
                }, 'image/png')
            }}>Save traced PNG</button>
            <button type="button" onClick={onExit}
                className="rounded-lg border border-neutral-200 px-3 py-1.5 font-medium hover:bg-neutral-100">
                Return to Standard
            </button>
        </div>
    </>
}
