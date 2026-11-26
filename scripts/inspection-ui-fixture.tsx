// The UI runner mounts this page in an isolated development checkout.
import FloorPlanEditor from '@/components/workspace/FloorPlanEditor'
import { applyOperations, emptyDocument } from '@/mcp/document'
import { completeDesign } from '@/mcp/design-completion'
import { archetypeBrief, createRoomOperations, getArchetype } from '@/mcp/archetypes'
import { inspectRequirements } from '@/mcp/design-requirements'
import { stageDesignPreview } from '@/mcp/stage-preview'
import { verifyDesign } from '@/mcp/verification'
import { sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'
import type { SceneJSON, SceneRoom } from '@/types/workspace'

function room(name: string, x: number, width: number, depth: number): SceneRoom {
    return {
        id: name, name, height: 2.8, floor_material: 'wood', wall_material: 'paint', wall_color: '#FFFFFF',
        shape: [{ x, z: 0 }, { x: x + width, z: 0 }, { x: x + width, z: depth }, { x, z: depth }],
        doors: [{ wall: 'south', position: 1.25, width: 0.9 }],
        windows: [{ wall: 'south', position: width - 1.1, width: 1.15, height: 1.2, sillHeight: 0.9 }],
    }
}

function legacyProject(kind: string) {
    const ground: SceneJSON = {
        rooms: [room(kind === 'office' ? 'Legacy office' : 'Legacy studio', 0, 6, 4.8)],
        furniture: [], stairs: [], outdoor_objects: [], extracted_at: '', floorplan_url: '',
    }
    if (kind === 'studio') return sceneJSONToFloorPlanState(ground)
    const floor = (id: string, order: number, rooms: SceneRoom[]) => ({
        ...ground, rooms, id, order, elevation: order * 2.8, label: order ? 'Upper Floor' : 'Ground Floor', visible: true,
    })
    const data = {
        ...ground,
        floors: kind === 'office' ? [floor('ground', 0, ground.rooms), floor('upper', 1, [room('Legacy meeting room', 0, 6, 4.8)])] :
            [floor('ground', 0, ground.rooms)],
        view_mode: 'stacked-full',
        roof: kind === 'roof' ? { type: 'flat', visible: true, material: 'brick-white', color: '#746E64', parapet: 0.16 } : undefined,
    }
    return sceneJSONToFloorPlanState(data)
}

export default async function InspectionFixture({ searchParams }: {
    searchParams: Promise<{ multi?: string; legacy?: string; gaming?: string }>
}) {
    const { multi, legacy, gaming } = await searchParams
    if (legacy) {
        const { projectFloorPlan, sceneConfig } = legacyProject(legacy)
        return <FloorPlanEditor initialProjectFloorPlan={projectFloorPlan} initialSceneConfig={sceneConfig} />
    }
    const source = emptyDocument()
    const floor_id = source.projectFloorPlan.activeFloorId
    if (gaming === 'before' || gaming === 'after') {
        const archetype = getArchetype('gaming-room')
        const operations = createRoomOperations(archetype, floor_id, { x: 0, z: 0, width: 8, depth: 6 }, true)
        const requestText = 'RGB lighting, gaming system, leather rug, white textured tiles'
        const { document } = gaming === 'before' ? applyOperations(source, operations.slice(0, 2), true) :
            stageDesignPreview({ name: archetype.label, document: source }, operations, true,
                { requestText, designBrief: archetypeBrief(archetype) }).preview
        if (gaming === 'after') {
            const requirements = inspectRequirements(document, requestText)
            const verification = verifyDesign(document, requirements)
            if (verification.requirements.placed !== 4 || verification.bare_surface_count ||
                verification.issues.some(issue => issue.severity === 'error')) {
                throw new Error('Gaming archetype is missing requirements, finishes, or clear geometry')
            }
        }
        return <FloorPlanEditor initialProjectFloorPlan={document.projectFloorPlan} initialSceneConfig={document.sceneConfig} />
    }
    const { document } = applyOperations(source, [
        { op: 'add_room', floor_id, ref: 'cafe', label: 'Coffee Bar & Lounge', x: 0, z: 0, width: 8, depth: 5.6 },
        { op: 'add_room', floor_id, ref: 'prep', label: 'Prep Kitchen', x: 8, z: 0, width: 3, depth: 5.6 },
        { op: 'add_opening', floor_id, ref: 'entry', room_id: 'cafe', type: 'door', wall: 'south', position: 1.1, width: 1.25, height: 2.1, sill_height: 0 },
        { op: 'add_opening', floor_id, ref: 'glass', room_id: 'cafe', type: 'window', wall: 'south', position: 5.1, width: 4.6, height: 1.6, sill_height: 0.55, variant: 'window-storefront' },
        { op: 'add_opening', floor_id, ref: 'prepglass', room_id: 'prep', type: 'window', wall: 'south', position: 1.5, width: 1.6, height: 1.3, sill_height: 0.85 },
        { op: 'place_furniture', floor_id, ref: 'counter', asset_id: 'cafe_counter', x: 3, z: 1.2, rotation: 0, width: 3.4 },
        { op: 'place_furniture', floor_id, ref: 'table', asset_id: 'dining_table', x: 5.9, z: 3.2, rotation: 0 },
        { op: 'place_furniture', floor_id, ref: 'seat', asset_id: 'chair', x: 5.9, z: 4.05, rotation: 0 },
        ...[8.5, 9.25, 10].map((x, i) => ({
            op: 'place_furniture' as const, floor_id, ref: `cabinet${i}`, asset_id: 'kitchen_cabinet_base', x, z: 0.7, rotation: 0,
        })),
        ...[2.5, 5.5].map((x, i) => ({
            op: 'add_light' as const, floor_id, ref: `pendant${i}`, type: 'ceiling_pendant' as const,
            anchor: { kind: 'point' as const, x, z: 2.7 }, height: 2.15, color: '#FFD6A0',
        })),
        ...(multi ? [
            { op: 'add_floor' as const, ref: 'upper', label: 'Upper Floor', height: 2.8 },
            { op: 'add_room' as const, floor_id: 'upper', ref: 'loft', label: 'Reading Loft', x: 0, z: 0, width: 8, depth: 5.6 },
        ] : []),
    ], true)
    completeDesign(document, { brief: 'Warm neighborhood coffee shop' }, true)
    if (multi) document.projectFloorPlan.viewMode = 'stacked-full'
    return <FloorPlanEditor initialProjectFloorPlan={document.projectFloorPlan} initialSceneConfig={document.sceneConfig} />
}
