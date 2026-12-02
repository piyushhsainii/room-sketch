'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker'
import { GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer'
import type { Scene3DHandle } from './3DScene'

type Source = ReturnType<Scene3DHandle['pathTracingSource']>
const presets = {
    preview: { samples: 16, scale: 0.65, bounces: 4 },
    detailed: { samples: 48, scale: 1, bounces: 6 },
}

function makeScene({ world, model, stage }: Source, environment: THREE.Texture) {
    const scene = new THREE.Scene()
    const sources: THREE.Object3D[] = []
    const glass = new Map<THREE.Material, THREE.Material>()
    function restoreGlass(material: THREE.Material) {
        const values = material.userData.pathTracingGlass
        if (!(material instanceof THREE.MeshPhysicalMaterial) || !values) return material
        const existing = glass.get(material)
        if (existing) return existing
        const restored = material.clone()
        restored.setValues(values)
        glass.set(material, restored)
        return restored
    }
    const copies = new Map<THREE.Object3D, THREE.Matrix4>()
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
            copy.material = Array.isArray(copy.material) ? copy.material.map(restoreGlass) : restoreGlass(copy.material)
        }
        if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight) {
            const light = copy as THREE.DirectionalLight | THREE.SpotLight
            object.target.getWorldPosition(light.target.position)
            scene.add(light.target)
        }
        copies.set(object, object.matrixWorld.clone())
        scene.add(copy)
    }
    return { scene, copies, glass }
}

export default function PhotorealisticPreview({ sceneRef, revision, onExit }: {
    sceneRef: RefObject<Scene3DHandle | null>
    revision: readonly unknown[]
    onExit?: () => void
}) {
    const host = useRef<HTMLDivElement>(null)
    const latestRevision = useRef(revision)
    useEffect(() => { latestRevision.current = revision }, [revision])
    const pausedRef = useRef(false)
    const [paused, setPaused] = useState(false)
    const [quality, setQuality] = useState<keyof typeof presets>('preview')
    const [status, setStatus] = useState('Preparing scene…')
    const [complete, setComplete] = useState(false)
    const capture = useRef<(() => void) | null>(null)

    useEffect(() => {
        const element = host.current
        if (!element) return
        const preset = presets[quality]
        let renderer: THREE.WebGLRenderer | undefined
        let tracer: WebGLPathTracer | undefined
        let worker: (GenerateMeshBVHWorker & { dispose(): void }) | undefined
        let environment: GradientEquirectTexture | undefined
        let frame = 0
        let glass = new Map<THREE.Material, THREE.Material>()
        let stopped = false
        let lost = false
        let building = false
        let applied: readonly unknown[] = []
        let camera: THREE.PerspectiveCamera | undefined
        let width = 0
        let height = 0
        let lastMove = 0
        let geometryChanged = false
        let copies = new Map<THREE.Object3D, THREE.Matrix4>()
        const previousCamera = new THREE.Matrix4()
        const previousProjection = new THREE.Matrix4()
        let previousStatus = ''
        const report = (value: string, done = false) => {
            if (value === previousStatus) return
            previousStatus = value
            setStatus(value)
            setComplete(done)
        }
        const fail = (message: string) => {
            lost = true
            cancelAnimationFrame(frame)
            if (renderer) renderer.domElement.style.visibility = 'hidden'
            capture.current = null
            report(message)
        }
        const onLost = (event: Event) => {
            event.preventDefault()
            fail('The GPU stopped responding. Standard rendering is active.')
        }

        async function build(source: Source) {
            if (!tracer || !environment || !renderer) return
            building = true
            geometryChanged = false
            applied = latestRevision.current
            renderer.domElement.style.visibility = 'hidden'
            report('Preparing scene…')
            try {
                camera = source.camera.clone()
                const snapshot = makeScene(source, environment)
                copies = snapshot.copies
                glass.forEach(material => material.dispose())
                glass = snapshot.glass
                await tracer.setSceneAsync(snapshot.scene, camera)
                if (stopped || lost) return
                lastMove = performance.now()
                building = false
                frame = requestAnimationFrame(tick)
            } catch {
                if (!stopped) fail('This scene could not be prepared. Standard rendering is active.')
            }
        }

        function tick(now: number) {
            if (stopped || lost || building || !renderer || !tracer) return
            if (document.hidden) {
                frame = requestAnimationFrame(tick)
                return
            }
            const source = sceneRef.current?.pathTracingSource()
            if (source?.model && (!camera || applied.some((value, i) => value !== latestRevision.current[i]))) {
                void build(source)
                return
            }
            frame = requestAnimationFrame(tick)
            if (!camera || !source) return
            source.camera.updateMatrixWorld()
            const scale = Math.min(preset.scale, 1600 / element!.clientWidth, 1200 / element!.clientHeight)
            const newWidth = Math.max(1, Math.round(element!.clientWidth * scale))
            const newHeight = Math.max(1, Math.round(element!.clientHeight * scale))
            let moved = !previousCamera.equals(source.camera.matrixWorld) ||
                !previousProjection.equals(source.camera.projectionMatrix) || newWidth !== width || newHeight !== height
            source.world.updateMatrixWorld(true)
            for (const [original, matrix] of copies) {
                if (!matrix.equals(original.matrixWorld)) {
                    matrix.copy(original.matrixWorld)
                    geometryChanged = true
                    moved = true
                }
            }
            if (moved) {
                previousCamera.copy(source.camera.matrixWorld)
                previousProjection.copy(source.camera.projectionMatrix)
                if (width !== newWidth || height !== newHeight) renderer.setSize(newWidth, newHeight, false)
                width = newWidth
                height = newHeight
                camera.copy(source.camera, false)
                camera.updateMatrixWorld()
                tracer.updateCamera()
                lastMove = now
                renderer.domElement.style.visibility = 'hidden'
            }
            if (now - lastMove < 250) {
                report('Standard preview while the scene moves')
                return
            }
            if (geometryChanged && source.model) {
                cancelAnimationFrame(frame)
                void build(source)
                return
            }
            if (pausedRef.current) {
                report('Paused')
                return
            }
            try {
                if (tracer.samples < preset.samples) {
                    tracer.renderSample()
                    if (lost) return
                    if (tracer.samples >= 1) renderer.domElement.style.visibility = 'visible'
                    report('Refining image…')
                } else {
                    report('Render complete', true)
                }
            } catch {
                fail('Path tracing could not continue. Standard rendering is active.')
            }
        }

        setComplete(false)
        try {
            renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', preserveDrawingBuffer: true })
            renderer.debug.onShaderError = () => {
                fail('This GPU could not compile the path tracer. Standard rendering is active.')
            }
            renderer.toneMapping = THREE.ACESFilmicToneMapping
            renderer.toneMappingExposure = 1
            if (!renderer.extensions.has('EXT_color_buffer_float') || !renderer.extensions.has('OES_texture_float_linear')) {
                fail('Path tracing is unavailable on this device. Standard rendering is active.')
            } else {
                const canvas = renderer.domElement
                canvas.className = 'size-full'
                canvas.style.visibility = 'hidden'
                canvas.addEventListener('webglcontextlost', onLost)
                element.appendChild(canvas)
                environment = new GradientEquirectTexture(128)
                environment.topColor.set('#dae8ff')
                environment.bottomColor.set('#78706a')
                environment.update()
                worker = new GenerateMeshBVHWorker() as GenerateMeshBVHWorker & { dispose(): void }
                tracer = new WebGLPathTracer(renderer)
                tracer.setBVHWorker(worker)
                tracer.tiles.set(3, 3)
                tracer.bounces = preset.bounces
                tracer.transmissiveBounces = 4
                tracer.textureSize.set(512, 512)
                tracer.rasterizeScene = false
                tracer.dynamicLowRes = false
                tracer.fadeDuration = 0
                tracer.renderDelay = 0
                capture.current = () => canvas.toBlob(blob => {
                    if (!blob || stopped || lost) return
                    const url = URL.createObjectURL(blob)
                    const link = document.createElement('a')
                    link.href = url
                    link.download = 'photorealistic-render.png'
                    link.click()
                    setTimeout(() => URL.revokeObjectURL(url), 1000)
                })
                frame = requestAnimationFrame(tick)
            }
        } catch {
            fail('Path tracing is unavailable on this device. Standard rendering is active.')
        }

        return () => {
            stopped = true
            capture.current = null
            cancelAnimationFrame(frame)
            renderer?.domElement.removeEventListener('webglcontextlost', onLost)
            renderer?.domElement.remove()
            worker?.dispose()
            tracer?.dispose()
            glass.forEach(material => material.dispose())
            environment?.dispose()
            renderer?.dispose()
            renderer?.forceContextLoss()
        }
    }, [quality, sceneRef])

    return <>
        <div ref={host} className="pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs shadow">
            <span role="status">{status}</span>
            <select aria-label="Photorealistic quality" value={quality} onChange={event => setQuality(event.target.value as keyof typeof presets)}>
                <option value="preview">Preview</option>
                <option value="detailed">Detailed</option>
            </select>
            <button type="button" onClick={() => {
                pausedRef.current = !pausedRef.current
                setPaused(pausedRef.current)
            }}>{paused ? 'Resume' : 'Pause'}</button>
            {complete && <button type="button" onClick={() => capture.current?.()}>Save PNG</button>}
            <button type="button" onClick={onExit}>Return to Standard</button>
        </div>
    </>
}
