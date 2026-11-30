import { DEFAULT_FP } from '../lib/constants'
import { compilePhysicalWalls, physicalOpenings, openingInterval, projectedOpenings, solidWallSegments } from '../lib/physical-walls'
import { roomOpenings } from '../lib/shared-openings'

export function mixedWalls() {
    const fp = structuredClone(DEFAULT_FP)
    fp.rooms = [{ id: 'foyer', label: 'Foyer', x: 0, z: 0, width: 4, depth: 4 }]
    fp.lineNodes = [{ id: 'a', x: 4, z: 4 }, { id: 'b', x: 4, z: 0 }]
    fp.lineSegments = [{ id: 'polygon-wall', nodeIds: ['a', 'b'], thickness: .15, wallType: 'solid', closed: false }]
    fp.openings = [{ id: 'passage', roomId: 'foyer', wall: 'east', type: 'opening', variant: 'opening-passage', position: 2, width: 1.4, height: 2.4, sillHeight: 0, swingDirection: 'inward' }]
    return fp
}

test('mixed rectangular and reversed polygon walls share one passage and one physical boundary', () => {
    const fp = mixedWalls(), walls = compilePhysicalWalls(fp)
    const east = walls.filter(w => w.a.x === 4 && w.b.x === 4)
    expect(east).toHaveLength(1)
    expect(east[0].owners).toEqual(['foyer', 'polygon-wall'])
    expect(east[0].openings[0].opening.id).toBe('passage')
    const projection = projectedOpenings(fp, fp.lineNodes[0], fp.lineNodes[1], () => false)[0]
    expect(projection).toMatchObject({ position: 2, sharedProjection: true })
    expect(projection.width).toBeCloseTo(1.4)
    expect(solidWallSegments(fp).filter(w => w.a.x === 4 && w.b.x === 4)).toHaveLength(2)
})

test('segment-hosted door cuts neighboring rectangular wall, without rendering a second leaf', () => {
    const fp = mixedWalls()
    fp.openings[0] = { ...fp.openings[0], roomId: 'polygon-wall', segmentNodeIds: ['a', 'b'], segmentT: .5 }
    expect(roomOpenings(fp.rooms[0], fp.rooms, fp.openings, fp)[0]).toMatchObject({ wall: 'east', position: 2, sharedProjection: true, segmentNodeIds: undefined })
})

test('a perpendicular wall at a door midpoint stays solid', () => {
    const fp = mixedWalls(), frame = physicalOpenings(fp)[0]
    expect(openingInterval(frame, { x: 3, z: 2 }, { x: 5, z: 2 })).toBeUndefined()
})

test('partial and diagonal overlaps split into canonical intervals', () => {
    const fp = mixedWalls()
    fp.lineNodes.push({ id: 'c', x: 4, z: 2 }, { id: 'd', x: 4, z: 6 })
    fp.lineSegments.push({ id: 'partial', nodeIds: ['c', 'd'], closed: false, thickness: .2, wallType: 'solid' })
    const walls = compilePhysicalWalls(fp).filter(w => w.a.x === 4 && w.b.x === 4)
    expect(walls).toHaveLength(3)
    expect(walls.map(w => w.owners.length)).toEqual([2, 3, 1])
    const diagonal = { opening: fp.openings[0], a: { x: 1, z: 1 }, b: { x: 2, z: 2 } }
    const interval = openingInterval(diagonal, { x: 3, z: 3 }, { x: 0, z: 0 })!
    expect(interval[0]).toBeCloseTo(Math.sqrt(2))
    expect(interval[1]).toBeCloseTo(2 * Math.sqrt(2))
})

test('a window does not create a walking passage', () => {
    const fp = mixedWalls(); fp.openings[0].type = 'window'
    expect(solidWallSegments(fp).filter(w => w.a.x === 4 && w.b.x === 4)).toHaveLength(1)
})
