'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { MathUtils, Mesh, type Object3D } from 'three'

export function CurtainWave({ model, drawScale, ambient }: { model: Object3D; drawScale: number; ambient: boolean }) {
    const invalidate = useThree(state => state.invalidate)
    const get = useThree(state => state.get)
    const reduced = useRef(true)
    const currentScale = useRef(drawScale)
    const { panels, channels } = useMemo(() => {
        const panels: { object: Object3D; outerEdge: number }[] = []
        const channels: number[][] = []
        model.traverse(object => {
            const side = object.userData.curtain_side
            if (side === -1 || side === 1) panels.push({ object, outerEdge: side * .84 })
            if (object instanceof Mesh && object.morphTargetInfluences?.length) {
                channels.push(object.morphTargetInfluences)
            }
        })
        return { panels, channels }
    }, [model])

    const pose = useCallback((scale: number) => {
        currentScale.current = scale
        for (const { object, outerEdge } of panels) {
            object.scale.x = scale
            object.position.x = outerEdge * (1 - scale)
        }
    }, [panels])

    useLayoutEffect(() => {
        pose(reduced.current ? drawScale : currentScale.current)
        invalidate()
    }, [drawScale, invalidate, pose])

    useEffect(() => {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)')
        let timer: ReturnType<typeof setInterval> | undefined
        const sync = () => {
            clearInterval(timer)
            reduced.current = query.matches
            if (query.matches || !ambient) {
                channels.forEach(weights => { weights[0] = 0 })
                invalidate()
                return
            }
            timer = setInterval(() => {
                if (!document.hidden && get().frameloop === 'demand') invalidate()
            }, 100)
        }
        sync()
        query.addEventListener('change', sync)
        return () => {
            clearInterval(timer)
            query.removeEventListener('change', sync)
        }
    }, [ambient, channels, get, invalidate])

    useFrame(({ clock, frameloop }, delta) => {
        if (currentScale.current !== drawScale) {
            const next = MathUtils.damp(currentScale.current, drawScale, 13, delta)
            pose(reduced.current || Math.abs(next - drawScale) < .002 ? drawScale : next)
            if (currentScale.current !== drawScale && frameloop === 'demand') invalidate()
        }
        if (!ambient || reduced.current || frameloop === 'never') return
        const weight = .5 - .5 * Math.cos(clock.elapsedTime * .95)
        channels.forEach(channel => { channel[0] = weight })
    })

    return null
}
