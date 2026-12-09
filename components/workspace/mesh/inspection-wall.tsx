import { Edges } from '@react-three/drei'
import type { EditorRoom } from '../lib/constants'
import type { Side } from '../lib/outdoor-anchors'

export type InspectionMode = 'solid' | 'cutaway' | 'xray'

export function sharedWallRuns(room: EditorRoom, side: Side, neighbors: readonly EditorRoom[], deduplicate = true): [number, number][] {
    const horizontal = side === 'north' || side === 'south'
    const width = horizontal ? room.width : room.depth
    const start = horizontal ? room.x : room.z
    const plane = side === 'north' ? room.z : side === 'south' ? room.z + room.depth : side === 'west' ? room.x : room.x + room.width
    return neighbors.flatMap((other): [number, number][] => {
        if (other.id === room.id) return []
        const boundary = side === 'north' ? other.z + other.depth : side === 'south' ? other.z : side === 'west' ? other.x + other.width : other.x
        if (Math.abs(boundary - plane) > 0.08) return []
        // Draw the common partition once when the opposite room also has walls.
        if (deduplicate && (other.wallType ?? 'solid') === 'solid' && room.id > other.id) return []
        const otherStart = horizontal ? other.x : other.z
        const left = Math.max(0, otherStart - start)
        const right = Math.min(width, otherStart + (horizontal ? other.width : other.depth) - start)
        return right > left ? [[left, right]] : []
    })
}

export function InspectionWall({ mode, x, z, length, height, depth, rotation = 0 }: {
    mode: Exclude<InspectionMode, 'solid'>; x: number; z: number
    length: number; height: number; depth: number; rotation?: number
}) {
    const holo = mode === 'xray'
    const h = holo ? height : Math.min(height, 0.56)
    return <mesh userData={{ inspectionWall: true }} position={[x, h / 2 + 0.008, z]} rotation={[0, rotation, 0]} raycast={() => {}}>
        <boxGeometry args={[length, h, depth]} />
        <meshBasicMaterial key={`material:${mode}`} color={holo ? '#48A6BB' : '#B0A395'} transparent={holo} opacity={holo ? 0.11 : 1}
            depthWrite={!holo} polygonOffset polygonOffsetFactor={1} toneMapped={false} />
        <Edges key={`edges:${mode}`} color={holo ? '#32788A' : '#726658'} transparent={holo} opacity={0.72} depthWrite={!holo} />
    </mesh>
}
