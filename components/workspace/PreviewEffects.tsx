import { useFrame, useThree } from '@react-three/fiber'
import { useImperativeHandle, useLayoutEffect, useRef, type RefObject } from 'react'
import { Matrix4, type Camera } from 'three'
import type { SceneQuality } from './hooks/useSceneQuality'
import { useVisualSettings } from './hooks/useVisualSettings'
import { createEffects } from './lib/preview-effects'
import { useScenePreparing } from './ScenePreparation'
import { selectViewMirror } from './MirrorLighting'

export type RenderView = (view: Camera) => void

export function PreviewEffects({quality, capture}: {
    quality: SceneQuality
    capture: RefObject<RenderView | null>
}) {
    const [settings] = useVisualSettings()
    const gl = useThree(state => state.gl)
    const scene = useThree(state => state.scene)
    const invalidate = useThree(state => state.invalidate)
    const busy = useScenePreparing()
    const runtime = useRef<ReturnType<typeof createEffects> | null>(null)
    const motion = useRef({eye: new Matrix4(), projection: new Matrix4(), until: 0, dragging: false, initialized: false})
    const active = useRef<{refresh: () => void} | null>(null)
    useLayoutEffect(() => {
        if (quality === 'performance' || !gl.extensions.has('EXT_color_buffer_float')) return
        const effects = createEffects(gl, scene, quality === 'high')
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
            effects.dispose()
            runtime.current = null
            active.current = null
        }
    }, [gl, scene, quality, invalidate])
    useImperativeHandle(capture, () => view => {
        selectViewMirror(scene, view)
        if (runtime.current) runtime.current.render(view, settings, false, busy, true)
        else gl.render(scene, view)
    }, [gl, scene, settings, busy])
    useLayoutEffect(() => { invalidate() }, [settings, invalidate, quality])

    // A positive priority replaces Fiber's default draw. Keep its demand loop
    // intact and ask for only one extra frame after the last movement.
    useFrame(({camera}) => {
        if (!runtime.current) return gl.render(scene, camera)
        camera.updateWorldMatrix(true, false)
        const state = motion.current
        if (state.dragging || !state.eye.equals(camera.matrixWorld) || !state.projection.equals(camera.projectionMatrix)) {
            if (settings.adaptive && state.initialized) active.current?.refresh()
            state.initialized = true
            state.eye.copy(camera.matrixWorld)
            state.projection.copy(camera.projectionMatrix)
            state.dragging = false
        }
        runtime.current.render(camera, settings, settings.adaptive && performance.now() < state.until, busy)
    }, 1)
    return null
}
