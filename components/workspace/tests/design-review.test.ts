import { DEFAULT_FP, type FloorPlanState } from '../lib/constants'
import { body, conflict, inspectGeometry } from '../lib/design-geometry'
import { moveItem, proposeMove, reviewFloor } from '../lib/design-review'
import { liveConflicts } from '../hooks/useFurnitureCollisions'
import type { PlacedFurniture } from '../lib/furniture-constants'
import { reviewLines } from '../lib/review-lines'

function floor(): FloorPlanState {
    return { ...structuredClone(DEFAULT_FP), rooms: [{ id: 'living', label: 'Living', x: 0, z: 0, width: 6, depth: 6 }],
        openings: [{ id: 'entry', type: 'door', roomId: 'living', wall: 'north', position: 3,
            width: 1, height: 2.2, sillHeight: 0, variant: 'door-swing-single', swingDirection: 'inward' }] }
}
const request = { floorId: 'ground', width: .8 }
const item = (id: string, x: number, z: number, type: PlacedFurniture['type'] = 'side_table'): PlacedFurniture =>
    ({ id, type, x, z, rotation: 0, scale: 1, targetWidth: .4, targetDepth: .4, targetHeight: .6 })

test('drag and review share rotated footprints, vertical separation, rugs and host exclusions', () => {
    const fp = floor()
    const a = { ...item('a', 2, 2), rotation: Math.PI / 4, targetWidth: 2, targetDepth: .2 }
    const b = item('b', 2.6, 2.6)
    fp.furniture = [a,b]
    expect(liveConflicts(fp,'a',2,2)).toContain('b')
    expect(inspectGeometry(fp).issues.some(i => i.rule === 'collision')).toBe(true)
    expect(liveConflicts(fp,'a',3,2)).not.toContain('b')
    expect(conflict(body(a,fp), body({ ...b, heightOffset: .6 },fp))).toBe(false)
    expect(conflict(body(a,fp), body({ ...b, type:'gaming_rug_rect' },fp))).toBe(false)
    expect(conflict(body(a,fp), { ...body(b,fp), host:'a' })).toBe(false)
})

test('swing sectors respect flip, outward and sliding doors, and real wall openings', () => {
    const fp = floor()
    fp.furniture = [{ ...item('box', 2.58, .84), targetWidth:.1, targetDepth:.1 }]
    const blocked = () => inspectGeometry(fp).issues.some(i => i.rule === 'door_swing')
    expect(blocked()).toBe(true)
    expect(liveConflicts(fp,'box',2.58,.84)).toContain('entry')
    fp.openings[0].flipped = true
    expect(blocked()).toBe(false)
    fp.openings[0].flipped = false
    fp.openings[0].swingDirection = 'outward'
    expect(blocked()).toBe(false)
    fp.openings[0].variant = 'door-sliding'
    fp.openings[0].swingDirection = 'inward'
    expect(blocked()).toBe(false)
    expect(liveConflicts(fp,'box',3,0).size).toBe(0)
    expect(liveConflicts(fp,'box',1,0)).toContain('box')
})

test('storage access responds to the configured target and rotation', () => {
    const fp = floor()
    fp.furniture = [item('wardrobe', 3, 3, 'wardrobe'), item('table', 3, 4)]
    const review = reviewFloor(fp, request)
    const access = review.issues.find(i => i.rule === 'access')!
    expect(access.available).toBeGreaterThan(.4)
    expect(access.available).toBeLessThan(.7)
    expect(reviewFloor(fp, { ...request, targets: { storage:.3 } }).issues).toHaveLength(0)
    fp.furniture[0].rotation = Math.PI / 2
    expect(inspectGeometry(fp).issues).toHaveLength(0)
})

test('a narrow shared doorway limits the widest route and closing it removes access', () => {
    const fp = floor()
    fp.rooms.push({ id:'study', label:'Study', x:6,z:0,width:4,depth:6 })
    fp.openings.push({ ...fp.openings[0], id:'inside', wall:'east', width:.7 })
    const q = { ...request, from:{x:3,z:3}, to:{x:8,z:3} }
    const result = reviewFloor(fp,q)
    expect(result.routes[0]).toMatchObject({ status:'narrow', width:.7 })
    expect(result.routes[0].bottleneck?.x).toBeCloseTo(6,0)
    expect(result.routes[0].path.length).toBeGreaterThan(1)
    expect(reviewFloor(fp, { ...q, width:.6 }).routes[0].status).toBe('clear')
    fp.openings.pop()
    expect(reviewFloor(fp,q).routes[0].status).toBe('blocked')
    expect(reviewFloor(fp,request).routes.find(r => r.id === 'study')?.status).toBe('blocked')
})

test('no entrance, obstructed start and an oversize grid are never a pass', () => {
    const fp = floor()
    fp.openings = []
    expect(reviewFloor(fp,request).note).toContain('No exterior')
    fp.furniture = [item('a',2,2)]
    expect(reviewFloor(fp,{ ...request, from:{ x:2,z:2 } }).routes[0].status).toBe('unverified')
    fp.rooms[0].width = 10000
    expect(reviewFloor(fp,request).note).toContain('limit')
})

test('a low table clears the sill while a taller one blocks the same window', () => {
    const fp = floor()
    fp.openings.push({ ...fp.openings[0], id:'window', type:'window', wall:'south', sillHeight:.9, height:1.2 })
    fp.furniture = [item('table',3,5.6)]
    expect(inspectGeometry(fp).issues).toHaveLength(0)
    fp.furniture[0].targetHeight = 1
    expect(inspectGeometry(fp).issues.map(i => i.rule)).toEqual(['window'])
})

test('stairs supply an arrival on an upper floor and floor cutouts stop traversal', () => {
    const fp = floor()
    fp.openings = []
    const stairs = { id:'flight', type:'stairs-straight' as const, x:1, z:1, width:1, depth:2, rotation:0, toLevel:'upper' }
    const upstairs = reviewFloor(fp,{ ...request, floorId:'upper', incoming:[stairs] })
    expect(upstairs.start?.label).toBe('Stair arrival')
    expect(upstairs.routes.find(r => r.id === 'flight')?.status).toBe('clear')
    fp.rooms.push({ id:'void',label:'Void', x:2.5,z:0,width:1,depth:6,cutout:{enabled:true} })
    const route = reviewFloor(fp,{ ...request,from:{x:1,z:3},to:{x:5,z:3} }).routes[0]
    expect(route.status).toBe('blocked')
})

test('chair pullback and sofa approach use opposite local directions', () => {
    const fp = floor()
    fp.furniture = [item('seat',2,2,'chair'),item('sofa',4,2,'sofa')]
    const analysis = reviewFloor(fp,request)
    expect(analysis.zones.find(z => z.id === 'seat')!.approach!.z).toBeGreaterThan(2)
    expect(analysis.zones.find(z => z.id === 'sofa')!.approach!.z).toBeLessThan(2)
    expect(analysis.routes.find(r => r.id === 'seat')?.status).toBe('clear')
})

test('suggestions recheck routes and do not mutate the original or anchored items', () => {
    const fp = floor()
    fp.furniture = [item('a',1,2),item('b',1.3,2)]
    const original = structuredClone(fp)
    const review = reviewFloor(fp, request)
    const proposal = proposeMove(fp, request, review, 0)!
    expect(proposal.after.issues).toHaveLength(0)
    expect(moveItem(fp,proposal.move)).not.toEqual(original)
    expect(fp).toEqual(original)
    expect(reviewLines({ ...review, path:review.routes[0].path }).length).toBeGreaterThan(1)
    fp.furniture.forEach(f => { f.indoorAnchor = { kind:'surface', targetId:'missing' } })
    expect(proposeMove(fp,request,review,0)).toBeUndefined()
})
