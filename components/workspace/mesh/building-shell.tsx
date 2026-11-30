import { BufferGeometry, DoubleSide, Float32BufferAttribute, Path, Shape } from 'three'
import { useEffect, useMemo } from 'react'
import { buildRoofFaces, type RoofFace } from '../lib/roof-geometry'
import { isFloorRoofVisible } from '../lib/roof-settings'
import { MATERIAL_REGISTRY } from '../lib/constants'
import { useTextureMaterialProps } from '../texture/textureLoader'
import type { Floor, RoofConfig } from '../lib/floor-data'
import type { EditorOpening, EditorRoom } from '../lib/constants'
import { facadePoint } from '../lib/outdoor-anchors'
import { sharedWallRuns } from './inspection-wall'
import type { Point } from '../lib/stairs-constants'

function RoofPanel({ face }: { face: RoofFace }) {
    const finish = MATERIAL_REGISTRY[face.material] ?? MATERIAL_REGISTRY.paint
    const { textures } = useTextureMaterialProps({ map: finish.textureUrl, normalMap: finish.normalMapUrl, roughnessMap: finish.roughnessMapUrl }, finish.repeatScale, finish.repeatScale)
    const geometry = useMemo(() => {
        const geometry = new BufferGeometry(), positions: number[] = [], uv: number[] = []
        const p = face.kind === 'surface' ? [...face.points].reverse() : face.points
        for (let i = 1; i < p.length - 1; i++) for (const point of [p[0], p[i], p[i + 1]]) {
            positions.push(...point); uv.push(point[0], point[2])
        }
        geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
        geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
        geometry.computeVertexNormals()
        return geometry
    }, [face])
    useEffect(() => () => geometry.dispose(), [geometry])
    return <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial {...textures} color={face.color} roughness={finish.roughness} metalness={finish.metalness} side={DoubleSide} />
    </mesh>
}

export function BuildingRoof({ roof, floor, floors, elevation }: { roof: RoofConfig; floor: Floor; floors?: Floor[]; elevation: number }) {
    const faces = useMemo(() => buildRoofFaces(roof, floors ?? [floor]).filter(face => face.floorId === floor.id), [roof, floors, floor])
    if (!isFloorRoofVisible(roof, floor.id)) return null
    return <group name={`roof-${floor.id}`} position={[0, elevation - floor.elevation, 0]}>
        {faces.map((face, i) => <RoofPanel key={face.sectionId + ':' + i} face={face} />)}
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
