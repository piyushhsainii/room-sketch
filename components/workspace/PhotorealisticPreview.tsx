'use client'

import { useEffect, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker'
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import type { Scene3DHandle } from './3DScene'

type Source = ReturnType<Scene3DHandle['pathTracingSource']>
const samples = 32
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


export default function PhotorealisticPreview({ sceneRef, onExit }: {
    sceneRef: RefObject<Scene3DHandle | null>
    onExit?: () => void
}) {
    const [status, setStatus] = useState('Preparing render…')
    const [image, setImage] = useState<string>()
    const [showImage, setShowImage] = useState(false)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        let renderer: THREE.WebGLRenderer | undefined
        let gl: WebGL2RenderingContext | undefined
        let tracer: WebGLPathTracer | undefined
        let worker: (GenerateMeshBVHWorker & { dispose(): void }) | undefined
        let environment: GradientEquirectTexture | undefined
        let denoiser: DenoiseMaterial | undefined
        let quad: FullScreenQuad | undefined
        let materials: Map<THREE.Material, THREE.Material> | undefined
        let frame = 0
        let stopped = false
        let released = false
        let imageUrl: string | undefined
        let fence: WebGLSync | null = null
        let progress = -1

        function release() {
            if (released) return
            released = true
            cancelAnimationFrame(frame)
            if (fence) gl?.deleteSync(fence)
            renderer?.domElement.removeEventListener('webglcontextlost', onLost)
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
            if (stopped || released) return
            release()
            setFailed(true)
            setStatus(message)
        }

        function onLost(event: Event) {
            event.preventDefault()
            fail('The GPU stopped responding. You can continue editing.')
        }

        function tick() {
            if (released || !renderer || !tracer || !gl) return
            try {
                if (fence) {
                    const result = gl.clientWaitSync(fence, 0, 0)
                    if (result === gl.TIMEOUT_EXPIRED) {
                        frame = requestAnimationFrame(tick)
                        return
                    }
                    if (result === gl.WAIT_FAILED) throw new Error('GPU work did not finish')
                    gl.deleteSync(fence)
                    fence = null
                }
                if (tracer.samples >= samples - 0.00001) {
                    if (!denoiser || !quad) return
                    setStatus('Finishing image…')
                    denoiser.map = tracer.target.texture
                    quad.render(renderer)
                    if (released) return
                    renderer.domElement.toBlob(blob => {
                        if (stopped || released) return
                        if (!blob) {
                            fail('The render could not be saved.')
                            return
                        }
                        imageUrl = URL.createObjectURL(blob)
                        setImage(imageUrl)
                        setStatus('Photorealistic render ready')
                        release()
                    })
                    return
                }
                tracer.renderSample()
                if (released) return
                // Submit one tile at a time. Leave the GPU available to the editor
                // while a tile is in flight and never block waiting on the fence.
                fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
                if (!fence) throw new Error('GPU fence unavailable')
                gl.flush()
                const percent = Math.floor(tracer.samples / samples * 10) * 10
                if (percent !== progress) {
                    progress = percent
                    setStatus(percent ? `Rendering image… ${percent}%` : 'Rendering image…')
                }
                frame = requestAnimationFrame(tick)
            } catch {
                fail('This device could not finish the photorealistic render.')
            }
        }

        async function start() {
            const source = sceneRef.current?.pathTracingSource()
            if (!source?.model) {
                frame = requestAnimationFrame(() => void start())
                return
            }
            try {
                const camera = source.camera.clone()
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
                const aspect = camera.aspect
                renderer.setSize(Math.max(1, Math.round(maxEdge * Math.min(1, aspect))),
                    Math.max(1, Math.round(maxEdge * Math.min(1, 1 / aspect))), false)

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
                tracer.dynamicLowRes = false
                tracer.renderToCanvas = false
                tracer.renderDelay = 0
                denoiser = new DenoiseMaterial({ sigma: 2.5, threshold: 0.15 })
                quad = new FullScreenQuad(denoiser)
                await tracer.setSceneAsync(snapshot.scene, camera)
                if (!released) frame = requestAnimationFrame(tick)
            } catch {
                fail('This scene could not be prepared for photorealistic rendering.')
            }
        }

        frame = requestAnimationFrame(() => void start())
        return () => {
            stopped = true
            release()
            if (imageUrl) URL.revokeObjectURL(imageUrl)
        }
    }, [sceneRef])

    const button = 'rounded-lg border border-neutral-200 px-3 py-2 font-medium text-neutral-800 hover:bg-neutral-100'
    return <>
        {showImage && image && <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- Local Blob URL from the renderer. */}
            <img src={image} alt="Photorealistic render from the captured camera" className="max-h-full max-w-full object-contain" />
        </div>}
        <section aria-label="Photorealistic render" className="absolute bottom-3 right-3 z-20 grid max-w-[calc(100%-1.5rem)] gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-xs shadow-md">
            <p role="status" className="font-medium">{status}</p>
            <div className="flex flex-wrap gap-2">
                {image && <>
                    <button type="button" className={button} onClick={() => setShowImage(value => !value)}>
                        {showImage ? 'Back to editor' : 'View render'}
                    </button>
                    <a className={button} href={image} download="photorealistic-render.png">Save PNG</a>
                </>}
                <button type="button" className={button} onClick={onExit}>{image || failed ? 'Dismiss' : 'Cancel render'}</button>
            </div>
        </section>
    </>
}
