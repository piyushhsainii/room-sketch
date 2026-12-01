import type { EditorOpening } from './constants'
import type { ProjectFloorPlan } from './floor-data'
import { spaceTopology, containsPoint } from './space-topology'

export type ArchitectureFinding = { code: string; floorId: string; entityId: string; message: string; blocking: boolean;
    openingPatch?: Partial<EditorOpening>; revealRoof?: boolean }
export function reviewArchitecture(plan: ProjectFloorPlan): ArchitectureFinding[] {
    const findings: ArchitectureFinding[] = []
    if (plan.roof?.type !== 'none' && plan.roof && !plan.roof.visible && !plan.roof.floorVisibility) findings.push({ code: 'configured_roof_hidden', floorId: plan.floors[0].id,
        entityId: 'roof', message: 'The configured roof is hidden in solid view.', blocking: false, revealRoof: true })
    for (const section of plan.roof?.sections ?? []) if (!plan.floors.some(f => f.id === section.floorId)) findings.push({
        code: 'roof_floor_missing', floorId: section.floorId, entityId: section.id, message: 'A roof section refers to a missing floor. Choose its host floor.', blocking: true })
    for (const floor of plan.floors) {
        const fp = floor.state
        for (const opening of fp.openings) {
            if (opening.type !== 'door') continue
            const patch: Partial<EditorOpening> = {}
            if (typeof opening.isOpen !== 'boolean') patch.isOpen = false
            if (!Number.isFinite(opening.openAmount) || opening.openAmount! < 0 || opening.openAmount! > 1)
                patch.openAmount = opening.isOpen ? 1 : 0
            if (Object.keys(patch).length) findings.push({ code: 'door_state_unset', floorId: floor.id, entityId: opening.id,
                message: 'Door open/closed state is missing or invalid. Normalize it without changing its type or placement.', blocking: false, openingPatch: patch })
        }
        const topology = spaceTopology(fp)
        const roots = new Set(topology.entrances)
        // Incoming stairs seed an upper floor; a source stair cannot exempt a sealed room.
        for (const source of plan.floors) for (const stair of source.state.stairs) if (stair.toLevel === floor.id) {
            const point = { x: stair.x + stair.width / 2, z: stair.z + stair.depth / 2 }
            for (const space of topology.spaces) if (containsPoint(point, space.polygon)) roots.add(space.id)
        }
        const reachable = topology.reachableFrom(roots)
        for (const room of topology.spaces) {
            if (room.open || topology.spaces.length === 1) continue
            const hasPortal = topology.portals.some(p => p.left.includes(room.id) || p.right.includes(room.id))
            if (!hasPortal) findings.push({ code: 'room_without_access', floorId: floor.id, entityId: room.id,
                message: `${room.label} has no usable door or passage.`, blocking: true })
            else if (roots.size && !reachable.has(room.id)) findings.push({ code: 'room_unreachable', floorId: floor.id, entityId: room.id,
                message: `${room.label} is disconnected from the entrance or incoming stair.`, blocking: true })
        }
    }
    return findings
}
export function repairArchitecture(plan: ProjectFloorPlan) {
    const findings = reviewArchitecture(plan), next = structuredClone(plan)
    const repaired: string[] = []
    for (const finding of findings) {
        if (finding.revealRoof) { next.roof.visible = true; repaired.push(finding.code); continue }
        const opening = next.floors.find(f => f.id === finding.floorId)?.state.openings.find(o => o.id === finding.entityId)
        if (opening && finding.openingPatch) { Object.assign(opening, finding.openingPatch); repaired.push(finding.code) }
    }
    return { plan: next, repaired, remaining: reviewArchitecture(next) }
}
