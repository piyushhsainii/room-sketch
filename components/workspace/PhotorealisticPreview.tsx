'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker'
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import type { Scene3DHandle } from './3DScene'

type Source = ReturnType<Scene3DHandle['pathTracingSource']>
const samples = 24
const maxEdge = 900

function makeScene({ world, model, stage }: Source, environment: THREE.Texture) {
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

    model?.traverseVisible(object => {
        if (object instanceof THREE.Mesh && object.renderOrder < 100 && !object.userData.workspaceTransformGuide &&
            !object.userData.workspaceIgnorePicking &&
            (Array.isArray(object.material) ? object.material : [object.material]).every(material =>
                material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)) sources.push(object)
    })
    if (stage) sources.push(stage)
    world.traverseVisible(object => {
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


export default function PhotorealisticPreview({ sceneRef, revision, onExit }: {
    sceneRef: RefObject<Scene3DHandle | null>
    revision: readonly unknown[]
    onExit?: () => void
}) {
    const host = useRef<HTMLDivElement>(null)
    const [status, setStatus] = useState('Preparing path tracing…')

    useEffect(() => {
        const element = host.current
        if (!element) return
        let renderer: THREE.WebGLRenderer | undefined
        let gl: WebGL2RenderingContext | undefined
        let tracer: WebGLPathTracer | undefined
        let worker: (GenerateMeshBVHWorker & { dispose(): void }) | undefined
        let environment: GradientEquirectTexture | undefined
        let denoiser: DenoiseMaterial | undefined
        let quad: FullScreenQuad | undefined
        let materials: Map<THREE.Material, THREE.Material> | undefined
        let frame = 0
        let released = false
        let fence: WebGLSync | null = null
        let camera: THREE.PerspectiveCamera | undefined
        let width = 0
        let height = 0
        let settled = false
        let lastStatus = ''
        const worldMatrix = new THREE.Matrix4()
        const projectionMatrix = new THREE.Matrix4()

        function report(message: string) {
            if (lastStatus === message) return
            lastStatus = message
            setStatus(message)
        }

        function release() {
            if (released) return
            released = true
            cancelAnimationFrame(frame)
            if (fence) gl?.deleteSync(fence)
            renderer?.domElement.removeEventListener('webglcontextlost', onLost)
            renderer?.domElement.remove()
            worker?.dispose()
            tracer?.dispose()
            quad?.dispose()
            denoiser?.dispose()
            materials?.forEach(material => material.dispose())
            environment?.dispose()
            renderer?.dispose()
            renderer?.forceContextLoss()
        }

        function fail(message: string) {
            if (released) return
            release()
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
                if (fence) {
                    const result = gl.clientWaitSync(fence, 0, 0)
                    if (result === gl.TIMEOUT_EXPIRED) return
                    if (result === gl.WAIT_FAILED) throw new Error('GPU work did not finish')
                    gl.deleteSync(fence)
                    fence = null
                }

                const source = sceneRef.current?.pathTracingSource()
                if (!source) return
                source.camera.updateWorldMatrix(true, false)
                const aspect = source.camera.aspect
                const nextWidth = Math.max(1, Math.round(maxEdge * Math.min(1, aspect)))
                const nextHeight = Math.max(1, Math.round(maxEdge * Math.min(1, 1 / aspect)))
                const resized = nextWidth !== width || nextHeight !== height
                if (resized || !worldMatrix.equals(source.camera.matrixWorld) ||
                    !projectionMatrix.equals(source.camera.projectionMatrix)) {
                    worldMatrix.copy(source.camera.matrixWorld)
                    projectionMatrix.copy(source.camera.projectionMatrix)
                    camera.copy(source.camera, false)
                    worldMatrix.decompose(camera.position, camera.quaternion, camera.scale)
                    camera.updateMatrixWorld(true)
                    if (resized) {
                        width = nextWidth
                        height = nextHeight
                        renderer.setSize(width, height, false)
                    }
                    tracer.updateCamera()
                    settled = false
                }

                if (settled) return
                if (tracer.samples >= samples - 0.00001 && denoiser && quad) {
                    denoiser.map = tracer.target.texture
                    quad.render(renderer)
                    settled = true
                    report('Path tracing active')
                } else {
                    tracer.renderSample()
                    if (tracer.samples > 0) renderer.domElement.style.visibility = 'visible'
                    report(tracer.samples >= 1 ? 'Refining lighting…' : 'Path tracing live')
                }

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
            if (released) return
            if (!source?.model) {
                frame = requestAnimationFrame(() => void start())
                return
            }
            try {
                camera = source.camera.clone()
                source.camera.getWorldPosition(camera.position)
                source.camera.getWorldQuaternion(camera.quaternion)
                camera.updateMatrixWorld()
                const canvas = document.createElement('canvas')
                gl = canvas.getContext('webgl2', { powerPreference: 'high-performance', preserveDrawingBuffer: true }) ?? undefined
                if (!gl) {
                    fail('Photorealistic rendering is unavailable on this device.')
                    return
                }
                renderer = new THREE.WebGLRenderer({ canvas, context: gl })
                renderer.domElement.addEventListener('webglcontextlost', onLost)
                renderer.debug.onShaderError = () => {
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

                environment = new GradientEquirectTexture(128)
                environment.topColor.set('#dae8ff')
                environment.bottomColor.set('#78706a')
                environment.update()
                const snapshot = makeScene(source, environment)
                materials = snapshot.materials
                worker = new GenerateMeshBVHWorker() as GenerateMeshBVHWorker & { dispose(): void }
                tracer = new WebGLPathTracer(renderer)
                tracer.setBVHWorker(worker)
                tracer.tiles.set(6, 6)
                tracer.bounces = 4
                tracer.transmissiveBounces = 4
                tracer.textureSize.set(512, 512)
                tracer.rasterizeScene = false
                tracer.rasterizeSceneCallback = () => {}
                tracer.dynamicLowRes = true
                tracer.lowResScale = 0.25
                tracer.renderDelay = 160
                tracer.fadeDuration = 100
                denoiser = new DenoiseMaterial({ sigma: 2.5, threshold: 0.15 })
                quad = new FullScreenQuad(denoiser)
                await tracer.setSceneAsync(snapshot.scene, camera)
                if (!released) frame = requestAnimationFrame(tick)
            } catch {
                fail('This scene could not be prepared for photorealistic rendering.')
            }
        }

        report('Preparing path tracing…')
        const buildTimer = window.setTimeout(() => void start(), 150)
        return () => {
            window.clearTimeout(buildTimer)
            release()
        }
    }, [revision, sceneRef])

    return <>
        <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs shadow-md">
            <span role="status">{status}</span>
            <button type="button" onClick={onExit}
                className="rounded-lg border border-neutral-200 px-3 py-1.5 font-medium hover:bg-neutral-100">
                Return to Standard
            </button>
        </div>
    </>
}
