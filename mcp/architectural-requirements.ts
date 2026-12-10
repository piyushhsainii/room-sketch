import { z } from 'zod'
import type { DesignDocument } from './document'
import { floorSpaces, spaceTopology } from '@/components/workspace/lib/space-topology'
import { checkRoute } from './routes'

export const architecturalFields = {
    id: z.string().min(1).max(100).optional(), source_feature_id: z.string().min(1).max(100).optional(),
    kind: z.enum(['catalog', 'room_count', 'connection', 'reachability', 'dimensions', 'stair_direction']).optional(),
    target_room_id: z.string().min(1).optional(), room_label: z.string().max(120).optional(),
    width: z.number().positive().max(100000).optional(), depth: z.number().positive().max(100000).optional(),
    unit: z.enum(['m', 'cm', 'mm', 'ft', 'in']).optional(),
    rotation: z.number().min(-360).max(360).optional(), tolerance: z.number().min(0).max(2).optional(),
    exact: z.boolean().optional(), clearance: z.number().min(.4).max(2).optional(),
    from: z.object({ x: z.number().finite(), z: z.number().finite() }).strict().optional(),
    to: z.object({ x: z.number().finite(), z: z.number().finite() }).strict().optional(),
}

type Input = { item: string; floor_id?: string; room_id?: string; quantity?: number } & {
    [K in keyof typeof architecturalFields]?: z.infer<(typeof architecturalFields)[K]>
}

export function inspectArchitectureRequirement(document: DesignDocument, requirement: Input) {
    const result = (ok: boolean, detail: string, evidence: string[] = []) => ({ item: requirement.item,
        id: requirement.id, source_feature_id: requirement.source_feature_id,
        status: ok ? 'placed' as const : 'unsupported' as const, detail, evidence })
    const floors = document.projectFloorPlan.floors.filter(f => !requirement.floor_id || f.id === requirement.floor_id)
    if (!floors.length) return result(false, 'The target floor is missing.')
    const spaces = floors.flatMap(f => floorSpaces(f.state))
    const room = spaces.find(s => s.id === requirement.room_id)
    if (requirement.kind === 'room_count') {
        const matches = spaces.filter(s => !requirement.room_label || s.label.toLowerCase().includes(requirement.room_label.toLowerCase()))
        const quantity = requirement.quantity ?? 1
        return result(requirement.exact !== false ? matches.length === quantity : matches.length >= quantity,
            `Verified ${matches.length} rooms; expected ${requirement.exact !== false ? 'exactly' : 'at least'} ${quantity}.`, matches.map(s => s.id))
    }
    if (requirement.kind === 'connection') {
        const floor = floors.find(f => floorSpaces(f.state).some(s => s.id === requirement.room_id))
        if (!floor || !requirement.target_room_id) return result(false, 'Both source and target spaces are required.')
        const topology = spaceTopology(floor.state)
        return result(topology.adjacency.get(requirement.room_id!)?.has(requirement.target_room_id) ?? false,
            'Direct connection is verified from effective wall openings.', [requirement.room_id!, requirement.target_room_id])
    }
    if (requirement.kind === 'reachability') {
        if (!requirement.floor_id || !requirement.from || !requirement.to) return result(false, 'Supply floor_id and explicit route endpoints.')
        try {
            const route = checkRoute(floors[0].state, requirement.from, requirement.to, requirement.clearance ?? .8)
            return result(route.connected, `Circulation check: ${route.reason}.`, requirement.room_id ? [requirement.room_id] : [])
        } catch { return result(false, 'Circulation analysis could not verify this route.') }
    }
    if (requirement.kind === 'dimensions') {
        if (!room) return result(false, 'The target space is missing.')
        if (requirement.width === undefined && requirement.depth === undefined) return result(false, 'Supply at least one explicit width or depth and its unit (default metres).')
        const factor = { m: 1, cm: .01, mm: .001, ft: .3048, in: .0254 }[requirement.unit ?? 'm']
        const xs = room.polygon.map(p => p.x), zs = room.polygon.map(p => p.z), tolerance = requirement.tolerance ?? .05
        const width = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs)
        return result((requirement.width === undefined || Math.abs(width - requirement.width * factor) <= tolerance) &&
            (requirement.depth === undefined || Math.abs(depth - requirement.depth * factor) <= tolerance),
            `Measured bounding dimensions ${width.toFixed(3)} × ${depth.toFixed(3)} m; tolerance ${tolerance} m.`, [room.id])
    }
    if (requirement.kind === 'stair_direction') {
        const stairs = floors.flatMap(f => f.state.stairs).filter(s => !requirement.room_id || spaces.some(r => r.id === requirement.room_id &&
            s.x + s.width / 2 >= Math.min(...r.polygon.map(p => p.x)) && s.x + s.width / 2 <= Math.max(...r.polygon.map(p => p.x)) &&
            s.z + s.depth / 2 >= Math.min(...r.polygon.map(p => p.z)) && s.z + s.depth / 2 <= Math.max(...r.polygon.map(p => p.z))))
        const wanted = requirement.rotation ?? 0
        const matches = stairs.filter(s => Math.abs(((s.rotation * 180 / Math.PI - wanted + 540) % 360) - 180) <= (requirement.tolerance ?? 1))
        return result(matches.length >= (requirement.quantity ?? 1), 'Stair heading is compared in degrees, with wraparound.', matches.map(s => s.id))
    }
    return result(false, 'Unrecognized architectural requirement.')
}
