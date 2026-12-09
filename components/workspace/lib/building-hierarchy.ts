import type { Floor } from './floor-data'
import { OPENING_VARIANT_LABELS, STAIRS_LABELS, WALL_DECOR_LABELS } from './constants'
import { FURNITURE_LABELS } from './furniture-constants'
import { LIGHT_FIXTURE_LABELS } from '../lights-constant'
import { OUTDOOR_OBJECT_LABELS } from './outdoor-constants'
import { resolveLightTransform } from './lights/resolveLightPosition'
import { positionedFurniture } from './indoor-anchors'

export type BuildingEntry = { key: string; label: string; floorId: string; entityId?: string; detail?: string; children?: BuildingEntry[] }

function contains(p: { x: number; z: number }, polygon: { x: number; z: number }[]) {
    let inside = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j]
        if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) inside = !inside
    }
    return inside
}

export function buildBuildingHierarchy(floors: readonly Floor[]): BuildingEntry[] {
    return [...floors].sort((a, b) => a.order - b.order).map(floor => {
        const fp = floor.state
        const entry = (id: string, label: string, detail?: string): BuildingEntry => ({ key: `${floor.id}/${id}`, floorId: floor.id, entityId: id, label, detail })
        const rooms = fp.rooms.map(r => ({ node: { ...entry(r.id, r.label || 'Room', `${r.width.toFixed(1)} × ${r.depth.toFixed(1)} m`), children: [] as BuildingEntry[] },
            polygon: [{ x: r.x, z: r.z }, { x: r.x + r.width, z: r.z }, { x: r.x + r.width, z: r.z + r.depth }, { x: r.x, z: r.z + r.depth }] }))
        const nodes = new Map(fp.lineNodes.map(n => [n.id, n]))
        for (const shape of fp.closedShapes ?? []) rooms.push({ node: { ...entry(shape.id, shape.label || (shape.cutout?.enabled ? 'Floor cutout' : 'Polygon room')), children: [] },
            polygon: shape.nodeIds.flatMap(id => nodes.has(id) ? [nodes.get(id)!] : []) })
        const loose: BuildingEntry[] = []
        const add = (item: BuildingEntry, owner?: string, point?: { x: number; z: number }) => {
            const room = rooms.find(r => r.node.entityId === owner) ?? (point ? rooms.find(r => contains(point, r.polygon)) : undefined)
            ;(room?.node.children ?? loose).push(item)
        }
        for (const r of fp.rooms) for (const side of ['north', 'east', 'south', 'west'] as const) add(entry(`${r.id}::wall::${side}`, `${side[0].toUpperCase()}${side.slice(1)} wall`), r.id)
        for (const [i, segment] of fp.lineSegments.entries()) {
            const owners = (fp.closedShapes ?? []).filter(s => segment.nodeIds.filter(id => s.nodeIds.includes(id)).length >= 2)
            const wall = entry(segment.id, `Wall ${i + 1}`)
            if (owners.length) owners.forEach(s => add({ ...wall, key: `${wall.key}/${s.id}` }, s.id))
            else loose.push(wall)
        }
        for (const opening of fp.openings) {
            const shape = opening.segmentNodeIds && (fp.closedShapes ?? []).find(s => opening.segmentNodeIds!.every(id => s.nodeIds.includes(id)))
            add(entry(opening.id, OPENING_VARIANT_LABELS[opening.variant ?? opening.type] ?? opening.type, `${opening.width.toFixed(2)} m`), shape ? shape.id : opening.roomId)
        }
        for (const f of fp.furniture ?? []) add(entry(f.id, f.modelLabel || FURNITURE_LABELS[f.type] || f.type), undefined, positionedFurniture(f, fp))
        for (const s of fp.stairs ?? []) add(entry(s.id, STAIRS_LABELS[s.type] ?? s.type), undefined, s)
        for (const l of fp.lights ?? []) {
            const transform = resolveLightTransform(l, fp)
            add(entry(l.id, LIGHT_FIXTURE_LABELS[l.type] ?? l.type), l.roomId,
                transform ? { x: transform.pos[0], z: transform.pos[2] } : undefined)
        }
        for (const d of fp.wallDecor ?? []) add(entry(d.id, WALL_DECOR_LABELS[d.type] ?? d.type), d.roomId)
        for (const o of fp.outdoorObjects ?? []) loose.push(entry(o.id, OUTDOOR_OBJECT_LABELS[o.type] ?? o.type))
        for (const a of fp.annotations ?? []) add(entry(a.id, a.text || 'Label'), undefined, a)
        return { key: floor.id, label: floor.label, floorId: floor.id, detail: `${floor.elevation.toFixed(2)} m${floor.visible ? '' : ' · hidden'}`,
            children: [...rooms.map(r => r.node), ...(loose.length ? [{ key: `${floor.id}/unassigned`, label: 'Other objects', floorId: floor.id, children: loose }] : [])] }
    })
}

export function filterBuildingHierarchy(entries: BuildingEntry[], query: string): BuildingEntry[] {
    const term = query.trim().toLowerCase()
    if (!term) return entries
    return entries.flatMap(entry => {
        if (`${entry.label} ${entry.detail ?? ''}`.toLowerCase().includes(term)) return [entry]
        const children = filterBuildingHierarchy(entry.children ?? [], term)
        return children.length ? [{ ...entry, children }] : []
    })
}
