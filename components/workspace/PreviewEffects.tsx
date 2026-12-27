import { useFrame, useThree } from '@react-three/fiber'
import { useContext, useImperativeHandle, useLayoutEffect, useRef, type RefObject } from 'react'
import { OverviewWallBatches } from './lib/render-policy'
import { Matrix4, type Camera } from 'three'
import { qualityController } from './lib/quality-controller'
import { setAutomaticQuality, type SceneQuality } from './hooks/useSceneQuality'
import { useVisualSettings } from './hooks/useVisualSettings'
import { createEffects } from './lib/preview-effects'
import { useScenePreparing } from './ScenePreparation'
import { selectViewMirror } from './MirrorLighting'
import { selectWindowDistance } from './lib/window-distance'

export type RenderView = (view: Camera) => void

export function PreviewEffects({quality, capture, gpuFrame, auto, multipleFloors}: {
    auto: boolean
    multipleFloors: boolean
    gpuFrame: RefObject<import('./WebGPUReview').GPUFrame | null>
    quality: SceneQuality
    capture: RefObject<RenderView | null>
}) {
    const [settings] = useVisualSettings()
    const batchWalls = useContext(OverviewWallBatches)
    const gl = useThree(state => state.gl)
    const scene = useThree(state => state.scene)
    const invalidate = useThree(state => state.invalidate)
    const busy = useScenePreparing()
    const controller = useRef(qualityController())
    const held = useRef(false)
    useLayoutEffect(() => {
        controller.current = qualityController()
        if (!auto) return
        const down = () => { held.current = true }
        const up = () => { held.current = false; invalidate() }
        gl.domElement.addEventListener('pointerdown', down)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        window.addEventListener('blur', up)
        return () => {
            held.current = false
            gl.domElement.removeEventListener('pointerdown', down)
            window.removeEventListener('pointerup', up)
            window.removeEventListener('pointercancel', up)
            window.removeEventListener('blur', up)
        }
    }, [auto, gl, invalidate, multipleFloors])
    const runtime = useRef<ReturnType<typeof createEffects> | null>(null)
    const motion = useRef({eye: new Matrix4(), projection: new Matrix4(), until: 0, dragging: false, initialized: false})
    const active = useRef<{refresh: () => void} | null>(null)
    useLayoutEffect(() => {
        const effects = quality !== 'performance' && gl.extensions.has('EXT_color_buffer_float')
            ? createEffects(gl, scene, quality === 'high') : null
        runtime.current = effects
        const canvas = gl.domElement
        const state = motion.current
        let timer: ReturnType<typeof setTimeout> | undefined
        function settle() {
            clearTimeout(timer)
            timer = setTimeout(invalidate, 270)
        }
        const drag = (event: PointerEvent) => {
            if (!event.buttons) return
            state.dragging = true
            settle()
        }
        canvas.addEventListener('pointermove', drag)
        const refresh = () => {
            state.until = performance.now() + 230
            settle()
        }
        active.current = { refresh }
        return () => {
            clearTimeout(timer)
            canvas.removeEventListener('pointermove', drag)
            effects?.dispose()
            runtime.current = null
            active.current = null
        }
    }, [gl, scene, quality, invalidate])
    useImperativeHandle(capture, () => view => {
        selectWindowDistance(scene, view)
        selectViewMirror(scene, view)
        try {
            if (runtime.current) runtime.current.render(view, settings, false, busy, true)
            else gl.render(scene, view)
        } finally {
            for (const child of scene.children) if (child.userData.windowDistance) child.visible = false
        }
    }, [gl, scene, settings, busy])
    useLayoutEffect(() => { invalidate() }, [settings, invalidate, quality])

    // A positive priority replaces Fiber's default draw. Keep its demand loop
    // intact and ask for only one extra frame after the last movement.
    useFrame(({camera}) => {
        camera.updateWorldMatrix(true, false)
        selectWindowDistance(scene, camera)
        const state = motion.current
        const moving = state.dragging || !state.eye.equals(camera.matrixWorld) || !state.projection.equals(camera.projectionMatrix)
        if (auto && !busy()) {
            const next = controller.current(performance.now(), moving, quality, multipleFloors ? 33.3 : 20, held.current)
            if (next) setAutomaticQuality(next)
        }
        if (moving) {
            if ((settings.adaptive || auto) && state.initialized) active.current?.refresh()
            state.initialized = true
            state.eye.copy(camera.matrixWorld)
            state.projection.copy(camera.projectionMatrix)
            state.dragging = false
        }
        const navigating = settings.adaptive && performance.now() < state.until
        if (gpuFrame.current && !busy()) {
            runtime.current?.standby()
            // Instancing these walls lowered draw count but increased warm
            // WebGPU frame time and changed edge pixels in the fixed view.
            return gpuFrame.current(settings, false, navigating, quality, batchWalls ?? false)
        }
        if (!runtime.current) return gl.render(scene, camera)
        runtime.current.render(camera, settings, navigating, busy, false, multipleFloors, batchWalls ?? true)
    }, 1)
    return null
}
