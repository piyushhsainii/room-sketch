import { DEFAULT_FP, type FloorPlanState } from '../lib/constants'
import { moveRoomWall, resizeRoom } from '../lib/shared-wall-editing'
import { compilePhysicalWalls, physicalOpenings, solidWallSegments } from '../lib/physical-walls'
import { roomOpenings } from '../lib/shared-openings'
import { deriveFlatPlan2D } from '../lib/export/flatten2d'
import { DEFAULT_SCENE_CONFIG } from '../lib/constants'
import { FloorHistory } from '../lib/floor-history'
import { DEFAULT_ROOF, type ProjectFloorPlan } from '../lib/floor-data'
import { updateActiveFloor } from '../lib/project-document'
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'

function adjoining(): FloorPlanState {
    return { ...structuredClone(DEFAULT_FP), rooms: [
        { id: 'a', label: 'Living', x: 0, z: 0, width: 4, depth: 4 },
        { id: 'b', label: 'Kitchen', x: 4, z: 0, width: 4, depth: 4 },
    ], openings: [{ id: 'door', roomId: 'a', wall: 'east', type: 'door', variant: 'door-single', position: 2, width: 1, height: 2.1, sillHeight: 0, swingDirection: 'inward' }] }
}

test('moving a partition resizes both rooms and preserves one shared doorway', () => {
    const fp = adjoining(), next = moveRoomWall(fp, 'a', 'east', 5)
    expect(next.rooms.map(r => [r.x, r.width])).toEqual([[0, 5], [5, 3]])
    expect(fp.rooms[0].width).toBe(4)
    expect(next.openings).toHaveLength(1)
    expect(roomOpenings(next.rooms[1], next.rooms, next.openings, next)).toEqual([expect.objectContaining({ wall: 'west', position: 2, sharedProjection: true })])
    const shared = compilePhysicalWalls(next).filter(w => w.a.x === 5 && w.b.x === 5)
    expect(shared).toHaveLength(1)
    expect(shared[0].owners).toEqual(['a', 'b'])
    expect(solidWallSegments(next).filter(w => w.a.x === 5 && w.b.x === 5)).toHaveLength(2)
    expect(physicalOpenings(next)[0].a.x).toBe(5)
    expect(deriveFlatPlan2D(next).openings[0].wx).toBe(5)
})

test('numeric width uses the same geometry as dragging, with neighbour minimum size', () => {
    const fp = adjoining()
    expect(resizeRoom(fp, 'a', { width: 5 })).toEqual(moveRoomWall(fp, 'a', 'east', 5))
    const next = resizeRoom(fp, 'a', { width: 20 })
    expect(next.rooms[0].width).toBe(7)
    expect(next.rooms[1].width).toBe(1)
})

test('partial shared boundaries all follow the long partition; endpoint-only contacts do not', () => {
    const fp = adjoining()
    fp.rooms[1].depth = 2
    fp.rooms.push({ id: 'c', label: 'Bath', x: 4, z: 2, width: 3, depth: 2 },
        { id: 'd', label: 'Separate', x: 4, z: 4, width: 3, depth: 2 })
    const next = moveRoomWall(fp, 'a', 'east', 5)
    expect(next.rooms.map(r => r.x)).toEqual([0, 5, 5, 4])
})

test('overlapping reversed polygon wall follows the shared partition with its opening', () => {
    const fp = adjoining()
    fp.lineNodes = [{ id: 'p', x: 4, z: 4 }, { id: 'q', x: 4, z: 0 }]
    fp.lineSegments = [{ id: 's', nodeIds: ['p', 'q'], closed: false, thickness: .15 }]
    fp.openings[0] = { ...fp.openings[0], roomId: 's', segmentNodeIds: ['p', 'q'], segmentT: .5 }
    const next = moveRoomWall(fp, 'a', 'east', 5)
    expect(next.lineNodes.map(n => n.x)).toEqual([5, 5])
    expect(physicalOpenings(next)[0].a.x).toBe(5)
    expect(compilePhysicalWalls(next).find(w => w.a.x === 5 && w.b.x === 5)?.owners).toEqual(['a', 'b', 's'])
})

test('moving the west boundary retains the east boundary and keeps perpendicular openings inside', () => {
    const fp = adjoining()
    fp.openings = [{ ...fp.openings[0], wall: 'north', position: 1, width: 1.5 }]
    const next = moveRoomWall(fp, 'a', 'west', 3.5)
    expect(next.rooms[0]).toMatchObject({ x: 2.5, width: 1.5 })
    expect(next.openings[0].position).toBe(.75)
    expect(physicalOpenings(next)[0].b.x).toBe(4)
})

test('north/south partitions move together and invalid requests do nothing', () => {
    const fp = adjoining()
    fp.rooms[1] = { ...fp.rooms[1], x: 0, z: 4 }
    expect(moveRoomWall(fp, 'a', 'south', 5).rooms[1]).toMatchObject({ z: 5, depth: 3 })
    expect(moveRoomWall(fp, 'missing', 'east', 4)).toBe(fp)
    expect(moveRoomWall(fp, 'a', 'east', NaN)).toBe(fp)
})

test('a locked neighbouring room blocks the partition move atomically', () => {
    const fp = adjoining()
    fp.rooms[1].dimensionLock = { width: 4 }
    expect(moveRoomWall(fp, 'a', 'east', 5)).toBe(fp)
})

test('shrinking a wall preserves spacing between multiple hosted openings', () => {
    const fp = adjoining()
    fp.openings = [
        { ...fp.openings[0], wall: 'north', position: .75 },
        { ...fp.openings[0], id: 'second', wall: 'north', position: 3.25 },
    ]
    const next = moveRoomWall(fp, 'a', 'west', 3)
    expect(next.rooms[0].width).toBe(3.5)
    expect(next.openings[1].position - next.openings[0].position).toBe(2.5)
    expect(next.openings[0].position).toBe(.5)
})

test('a partition edit survives save conversion and undoes/redoes both faces as one floor action', () => {
    const fp = adjoining(), next = moveRoomWall(fp, 'a', 'east', 5)
    const history = new FloorHistory(), before = { fp, sceneConfig: DEFAULT_SCENE_CONFIG }, after = { ...before, fp: next }
    history.record('ground', before)
    expect(history.step('ground', 'undo', after)?.fp).toEqual(fp)
    expect(history.step('ground', 'redo', before)?.fp).toEqual(next)
    const plan: ProjectFloorPlan = { floors: [{ id: 'ground', label: 'Ground', order: 0, elevation: 0, visible: true, state: fp }],
        activeFloorId: 'ground', viewMode: 'single', showUnderlay: false, roof: DEFAULT_ROOF }
    const saved = projectFloorPlanToSceneJSON(updateActiveFloor(plan, next), DEFAULT_SCENE_CONFIG)
    const reloaded = sceneJSONToFloorPlanState(saved).projectFloorPlan.floors[0].state
    expect(reloaded.rooms.map(r => [r.x, r.width])).toEqual([[0, 5], [5, 3]])
    expect(physicalOpenings(reloaded)[0].a.x).toBe(5)
})
