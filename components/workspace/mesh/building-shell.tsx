import { WallMat } from '../objects/wallmat'
import { Path, Shape } from 'three'
import { useMemo } from 'react'
import type { Floor, RoofConfig } from '../lib/floor-data'
import type { EditorOpening, EditorRoom } from '../lib/constants'
import { facadePoint } from '../lib/outdoor-anchors'
import { sharedWallRuns } from './inspection-wall'
import type { Point } from '../lib/stairs-constants'

export function BuildingRoof({ roof, floor, elevation }: { roof: RoofConfig; floor: Floor; elevation: number }) {
    if (roof.type !== 'flat' || !roof.visible) return null
    const overhang = Math.max(0, roof.overhang ?? 0.12)
    const cap = roof.color ?? '#54504B'
    const material = roof.material ?? 'paint'
    const parapet = Math.max(0, roof.parapet ?? 0)
    const rooms = floor.state.rooms.filter(room => (room.wallType ?? 'solid') === 'solid')
    const nodes = new Map(floor.state.lineNodes.map(node => [node.id, node]))
    return <group position={[0, elevation + floor.state.roomHeight, 0]}>
        {rooms.map(room => {
            const borders = (['north', 'south', 'east', 'west'] as const).map(side =>
                sharedWallRuns(room, side, rooms, false).length === 0)
            const offsets = borders.map(exposed => exposed ? overhang : 0)
            const [north, south, east, west] = offsets
            const width = room.width + west + east, depth = room.depth + north + south
            const x = room.x + (width / 2) - west, z = room.z + (depth / 2) - north
            return <group key={room.id} position={[x, 0, z]}>
                <mesh position={[0, 0.078, 0]} castShadow receiveShadow>
                    <boxGeometry args={[width, 0.15, depth]} />
                    <WallMat mat={material} color={cap} width={width} height={depth} depth={0.15} roughness={0.92} />
                </mesh>
                {parapet > 0 && [-1, 1].map(sign => <group key={sign}>
                    {borders[sign < 0 ? 0 : 1] && <mesh position={[0, 0.15 + parapet / 2, sign * (depth / 2 - 0.035)]} castShadow>
                        <boxGeometry args={[width, parapet, 0.07]} />
                        <meshStandardMaterial color={cap} roughness={0.88} />
                    </mesh>}
                    {borders[sign < 0 ? 3 : 2] && <mesh position={[sign * (width / 2 - 0.035), 0.15 + parapet / 2, 0]} castShadow>
                        <boxGeometry args={[0.07, parapet, Math.max(0.03, depth - 0.14)]} />
                        <meshStandardMaterial color={cap} roughness={0.88} />
                    </mesh>}
                </group>)}
            </group>
        })}
        {!rooms.length && floor.state.closedShapes.filter(shape => !shape.cutout?.enabled).map(shape => {
            const points = shape.nodeIds.map(id => nodes.get(id)).filter(node => node !== undefined)
            if (points.length < 3) return null
            const slab = new Shape()
            slab.moveTo(points[0].x, -points[0].z)
            for (const point of points.slice(1)) slab.lineTo(point.x, -point.z)
            slab.closePath()
            return <mesh key={shape.id} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
                <extrudeGeometry args={[slab, { depth: 0.15, bevelEnabled: false }]} />
                <meshStandardMaterial color={cap} roughness={0.92} />
            </mesh>
        })}
    </group>
}

export function RoomTrim({ room, height, openings, baseboard, ceiling, neighbors, ceilingCutouts }: {
    room: EditorRoom; height: number; openings: EditorOpening[]; baseboard?: string; ceiling?: string; neighbors: EditorRoom[]
    ceilingCutouts?: Point[][]
}) {
    const ceilingShape = useMemo(() => {
        if (!ceiling) return
        const cutouts = ceilingCutouts?.filter(points => points.every(p =>
            p.x > room.x + 1e-6 && p.x < room.x + room.width - 1e-6 &&
            p.z > room.z + 1e-6 && p.z < room.z + room.depth - 1e-6))
        if (!cutouts?.length) return
        const w = room.width / 2, d = room.depth / 2
        const shape = new Shape()
        shape.moveTo(-w, -d)
        shape.lineTo(w, -d)
        shape.lineTo(w, d)
        shape.lineTo(-w, d)
        shape.closePath()
        for (const points of cutouts) {
            const hole = new Path()
            hole.moveTo(points[0].x - room.x - w, points[0].z - room.z - d)
            for (const point of points.slice(1)) hole.lineTo(point.x - room.x - w, point.z - room.z - d)
            hole.closePath()
            shape.holes.push(hole)
        }
        return shape
    }, [room, ceiling, ceilingCutouts])
    if ((room.wallType ?? 'solid') !== 'solid' || (!baseboard && !ceiling)) return null
    const thickness = room.wallThickness ?? 0.15
    return <>
        {ceiling && <mesh position={[room.x + room.width / 2, height - 0.012, room.z + room.depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
            {ceilingShape ? <shapeGeometry args={[ceilingShape]} /> : <planeGeometry args={[room.width, room.depth]} />}
            <meshStandardMaterial color={ceiling} roughness={0.95} />
        </mesh>}
        {baseboard && room.width >= 0.4 && room.depth >= 0.4 && (['north', 'south'] as const).flatMap(side => {
            if (sharedWallRuns(room, side, neighbors, false).length) return []
            return (['west', 'east'] as const).flatMap(end => {
                if (sharedWallRuns(room, end, neighbors, false).length) return []
                const x = room.x + (end === 'east' ? room.width : 0)
                const z = room.z + (side === 'south' ? room.depth : 0)
                const nearOpening = openings.some(opening => {
                    const span = opening.wall === side ? room.width : room.depth
                    const atEnd = opening.wall === side ? end === 'east' : side === 'south'
                    return (opening.wall === side || opening.wall === end) &&
                        Math.abs(opening.position - (atEnd ? span : 0)) < opening.width / 2 + 0.045
                })
                if (nearOpening) return []
                return [<mesh key={side + end} position={[x, height / 2, z]} receiveShadow>
                    <boxGeometry args={[0.055, height, 0.055]} /><meshStandardMaterial color="#56504B" roughness={0.68} />
                </mesh>]
            })
        })}
        {baseboard && (['north', 'south', 'east', 'west'] as const).flatMap(side => {
            const span = side === 'north' || side === 'south' ? room.width : room.depth
            const doors = openings.filter(opening => opening.wall === side && opening.sillHeight < 0.085)
                .sort((a, b) => a.position - b.position)
            const runs: [number, number][] = []
            let start = thickness
            for (const opening of doors) {
                const left = opening.position - opening.width / 2
                if (left > start) runs.push([start, left])
                start = Math.max(start, opening.position + opening.width / 2)
            }
            if (span - thickness > start) runs.push([start, span - thickness])
            return runs.map(([a, b]) => {
                const { x, z, nx, nz, rotation } = facadePoint(room, side, (a + b) / 2)
                return <mesh key={side + a} position={[x - nx * (thickness + 0.012), 0.047, z - nz * (thickness + 0.012)]}
                    rotation={[0, rotation, 0]} receiveShadow>
                    <boxGeometry args={[b - a, 0.09, 0.023]} /><meshStandardMaterial color={baseboard} roughness={0.76} />
                </mesh>
            })
        })}
    </>
}
