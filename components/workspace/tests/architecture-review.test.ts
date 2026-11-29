import { DEFAULT_FP, type EditorOpening, type EditorRoom } from '../lib/constants'
import type { ProjectFloorPlan } from '../lib/floor-data'
import { roomOpenings } from '../lib/shared-openings'
import { repairArchitecture, reviewArchitecture } from '../lib/architecture-review'

const room = (id: string, x: number, z: number, width = 4, depth = 4): EditorRoom => ({ id, label: id, x, z, width, depth })
const door = (wall: EditorOpening['wall'] = 'east'): EditorOpening => ({ id: 'door', roomId: 'a', wall, position: 2, width: .9, height: 2.1, sillHeight: 0, type: 'door', variant: 'door-pocket', swingDirection: 'inward' })
const plan = (): ProjectFloorPlan => ({ floors: [{ id: 'upper', label: 'Upper', order: 1, elevation: 2.7, visible: true,
    state: { ...structuredClone(DEFAULT_FP), rooms: [room('a', 0, 0), room('b', 4, 0)], openings: [door()] } }],
    activeFloorId: 'upper', viewMode: 'stacked-full', showUnderlay: false, roof: { type: 'gable', visible: false } })

test.each([
    ['east', room('b', 4, 1), 'west', 1], ['west', room('b', -4, 1), 'east', 1],
    ['north', room('b', 1, -4), 'south', 1], ['south', room('b', 1, 4), 'north', 1],
] as const)('projects %s doors onto the adjacent wall with the correct origin', (wall, adjacent, opposite, position) => {
    const source = room('a', 0, 0), opening = door(wall)
    expect(roomOpenings(adjacent, [source, adjacent], [opening])).toEqual([
        expect.objectContaining({ id: 'door', roomId: 'b', wall: opposite, position, sharedProjection: true }),
    ])
    expect(opening.roomId).toBe('a')
    expect(roomOpenings(source, [source, adjacent], [opening])[0].sharedProjection).toBeUndefined()
})
test('does not project across gaps, beyond wall ends or duplicate a saved opening', () => {
    const source = room('a', 0, 0), adjacent = room('b', 4, 0), opening = door()
    expect(roomOpenings(room('b', 4.1, 0), [source], [opening])).toEqual([])
    expect(roomOpenings(room('b', 4, 3), [source], [opening])).toEqual([])
    const own = { ...opening, id: 'other', roomId: 'b', wall: 'west' as const }
    expect(roomOpenings(adjacent, [source, adjacent], [opening, own])).toEqual([own])
})
test('repairs legacy door states and hidden roofs without mutating geometry; repeated repair is stable', () => {
    const source = plan(), before = structuredClone(source), result = repairArchitecture(source)
    expect(result.repaired).toEqual(['configured_roof_hidden', 'door_state_unset'])
    expect(result.plan.roof.visible).toBe(true)
    expect(result.plan.floors[0].state.openings[0]).toEqual({ ...door(), isOpen: false, openAmount: 0 })
    expect(result.remaining).toEqual([])
    expect(source).toEqual(before)
    expect(repairArchitecture(result.plan).repaired).toEqual([])
})
test('detects inaccessible rooms without inventing doors', () => {
    const source = plan(); source.floors[0].state.openings = []
    expect(reviewArchitecture(source).filter(f => f.code === 'room_without_access')).toHaveLength(2)
    expect(repairArchitecture(source).plan.floors[0].state.openings).toEqual([])
})
