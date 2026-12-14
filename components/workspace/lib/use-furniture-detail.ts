import { startTransition, useDeferredValue, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3, type Object3D } from 'three'
import type { SceneQuality } from '../hooks/useSceneQuality'

const levels = ['high', 'balanced', 'performance'] as const

export function distanceDetail(distance: number, size: number, previous: number) {
    const relative = distance / Math.max(0.5, size)
    const near = previous === 0 ? 7 : 6
    const far = previous === 2 ? 14 : 16
    return relative <= near ? 0 : relative < far ? 1 : 2
}

export function useFurnitureDetail(quality: SceneQuality, enabled: boolean, x: number, y: number, z: number, size: number,
    object?: RefObject<Object3D | null>): SceneQuality {
    const camera = useThree(state => state.camera)
    const [center] = useState(() => new Vector3())
    const distance = () => Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z)
    const [level, setLevel] = useState(() => distanceDetail(distance(), size, 1))
    const previous = useRef(level)
    useFrame(() => {
        if (!enabled || quality === 'performance') return
        const worldDistance = object?.current
            ? camera.position.distanceTo(object.current.getWorldPosition(center))
            : distance()
        const next = distanceDetail(worldDistance, size, previous.current)
        if (next !== previous.current) {
            previous.current = next
            // Keep the committed LOD visible if the next GLTF suspends.
            startTransition(() => setLevel(next))
        }
    })
    const deferred = useDeferredValue(level)
    return enabled ? levels[Math.max(levels.indexOf(quality), deferred)] : quality
}
