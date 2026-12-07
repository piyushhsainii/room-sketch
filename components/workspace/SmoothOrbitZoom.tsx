'use client'

import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { OrbitControls } from 'three-stdlib'
import { Vector3, type PerspectiveCamera } from 'three'
import { stepOrbitZoom, targetOrbitZoom, zoomWheelPixels, type ZoomMotion } from './lib/orbit-zoom'

const cancellations = new WeakMap<OrbitControls, () => void>()
export function cancelSmoothOrbitZoom(controls: OrbitControls) { cancellations.get(controls)?.() }

/** Ease wheel dolly without changing OrbitControls' rotation, pan, touch or public camera API. */
export function SmoothOrbitZoom() {
    const controls = useThree(state => state.controls) as OrbitControls | undefined
    const invalidate = useThree(state => state.invalidate)
    const motion = useRef<ZoomMotion | null>(null)
    const expectedDistance = useRef(0)
    const offset = useRef(new Vector3())
    const reducedMotion = useRef<MediaQueryList | null>(null)
    const lastTick = useRef(0)

    useEffect(() => {
        if (!controls?.domElement || !(controls.object as PerspectiveCamera).isPerspectiveCamera) return
        const element = controls.domElement
        reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)')
        const finish = () => {
            if (!motion.current) return
            motion.current = null
            controls.dispatchEvent({ type: 'end', target: controls })
        }
        const wheel = (event: WheelEvent) => {
            if (!controls.enabled || !controls.enableZoom || event.defaultPrevented) return
            const pixels = zoomWheelPixels(event.deltaY, event.deltaMode, element.clientHeight)
            if (!pixels) return
            event.preventDefault()
            event.stopImmediatePropagation()
            const distance = controls.object.position.distanceTo(controls.target)
            // A preset or framing operation may have moved the camera since the last frame.
            if (motion.current && Math.abs(distance - expectedDistance.current) > .0001 * Math.max(1, distance)) finish()
            if (!motion.current) {
                lastTick.current = performance.now()
                controls.dispatchEvent({ type: 'start', target: controls })
            }
            motion.current = targetOrbitZoom(motion.current, distance, pixels, controls.minDistance, controls.maxDistance, controls.zoomSpeed)
            expectedDistance.current = distance
            invalidate()
        }
        element.addEventListener('wheel', wheel, { passive: false, capture: true })
        element.addEventListener('pointerdown', finish, true)
        window.addEventListener('blur', finish)
        cancellations.set(controls, finish)
        return () => {
            element.removeEventListener('wheel', wheel, true)
            element.removeEventListener('pointerdown', finish, true)
            window.removeEventListener('blur', finish)
            cancellations.delete(controls)
            finish()
        }
    }, [controls, invalidate])

    // Drei updates orbit rotation at -1. Preserve that direction, easing only its radius.
    useFrame(() => {
        const current = motion.current
        if (!controls || !current) return
        const distance = controls.object.position.distanceTo(controls.target)
        if (!controls.enabled || !controls.enableZoom || Math.abs(distance - expectedDistance.current) > .0001 * Math.max(1, distance)) {
            motion.current = null
            controls.dispatchEvent({ type: 'end', target: controls })
            return
        }
        // Demand canvases can supply a very large frame delta after sitting idle.
        const now = performance.now()
        const seconds = Math.max(0, (now - lastTick.current) / 1000)
        lastTick.current = now
        const step = stepOrbitZoom(current, reducedMotion.current?.matches ? 1 : seconds)
        const radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, step.distance))
        offset.current.copy(controls.object.position).sub(controls.target).setLength(radius)
        controls.object.position.copy(controls.target).add(offset.current)
        expectedDistance.current = radius
        controls.update()
        motion.current = step.done ? null : step.motion
        if (step.done) controls.dispatchEvent({ type: 'end', target: controls })
        else invalidate()
    }, -.5)
    return null
}
