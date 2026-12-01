import { DEFAULT_FP } from '../lib/constants'
import type { Floor, RoofConfig } from '../lib/floor-data'
import { buildRoofFaces } from '../lib/roof-geometry'
import { roofConfigSchema } from '../lib/roof-schema'
import { deleteDocumentFloor } from '../lib/project-document'

const floor = (id = 'ground', elevation = 0, x = 0, z = 0, width = 8, depth = 6): Floor => ({
    id, label: id, elevation, order: elevation ? 1 : 0, visible: true,
    state: { ...structuredClone(DEFAULT_FP), rooms: [{ id: id + '-room', label: 'Room', x, z, width, depth }] },
})
const config = (type: RoofConfig['type']): RoofConfig => ({ type, visible: true, pitch: 30, overhang: 0, thickness: .12, color: '#E84E37' })
const projectedArea = (points: [number, number, number][]) => Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length]; return sum + p[0] * q[2] - q[0] * p[2]
}, 0)) / 2

test.each(['flat', 'gable', 'hip', 'shed'] as const)('%s covers the footprint once with finite coordinates', type => {
    const faces = buildRoofFaces(config(type), [floor()])
    expect(faces.length).toBeGreaterThan(0)
    expect(faces.flatMap(face => face.points.flat()).every(Number.isFinite)).toBe(true)
    expect(faces.filter(face => face.kind === 'surface').reduce((sum, face) => sum + projectedArea(face.points), 0)).toBeCloseTo(48, 5)
})
test('gable ridge height follows pitch and changes axis', () => {
    for (const ridgeAxis of ['x', 'z'] as const) {
        const faces = buildRoofFaces({ ...config('gable'), ridgeAxis }, [floor()])
        const heights = faces.filter(face => face.kind === 'surface').flatMap(face => face.points.map(p => p[1]))
        expect(Math.max(...heights)).toBeCloseTo(2.7 + .12 + (ridgeAxis === 'x' ? 3 : 4) * Math.tan(Math.PI / 6))
    }
})
test('upper storey removes the covered lower roof without losing exposed wings', () => {
    const faces = buildRoofFaces(config('gable'), [floor(), floor('upper', 2.7, 2, 1, 4, 4)])
    const area = faces.filter(face => face.kind === 'surface' && face.floorId === 'ground').reduce((sum, face) => sum + projectedArea(face.points), 0)
    expect(area).toBeCloseTo(48 - 4 ** 2, 5)
    expect(faces.some(face => face.floorId === 'upper')).toBe(true)
})
test('crossed sections keep a single upper envelope across the overlap', () => {
    const roof: RoofConfig = { ...config('gable'), sections: [
        { id: 'east-west', floorId: 'ground', type: 'gable', x: 0, z: 2, width: 8, depth: 2, ridgeAxis: 'x' },
        { id: 'north-south', floorId: 'ground', type: 'gable', x: 3, z: 0, width: 2, depth: 6, ridgeAxis: 'z' },
    ] }
    const faces = buildRoofFaces(roof, [floor()]).filter(face => face.kind === 'surface')
    expect(new Set(faces.map(face => face.sectionId)).size).toBe(2)
    expect(faces.reduce((sum, face) => sum + projectedArea(face.points), 0)).toBeCloseTo(16 + 12 - 4, 5)
})
test('hidden roofs and none produce no geometry; flat parapets retain their height', () => {
    expect(buildRoofFaces({ ...config('gable'), visible: false }, [floor()])).toEqual([])
    expect(buildRoofFaces(config('none'), [floor()])).toEqual([])
    expect(buildRoofFaces(undefined, [floor()])).toEqual([])
    const points = buildRoofFaces({ ...config('flat'), parapet: .4 }, [floor()]).flatMap(face => face.points)
    expect(Math.max(...points.map(p => p[1]))).toBeCloseTo(3.22)
})
test('legacy flat roof defaults retain their finish, overhang and slab thickness', () => {
    const faces = buildRoofFaces({ type: 'flat', visible: true }, [floor()])
    const points = faces.flatMap(face => face.points)
    expect(faces[0].color).toBe('#54504B')
    expect(Math.min(...points.map(p => p[0]))).toBeCloseTo(-.12)
    expect(Math.max(...points.map(p => p[1]))).toBeCloseTo(2.85)
})
test('concave polygon rooms retain their footprint rather than roofing the bounding rectangle', () => {
    const source = floor()
    source.state.rooms = []
    source.state.lineNodes = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]].map(([x, z], i) => ({ id: String(i), x, z }))
    source.state.closedShapes = [{ id: 'l-room', nodeIds: source.state.lineNodes.map(p => p.id), label: 'Room' }]
    const faces = buildRoofFaces(config('gable'), [source])
    expect(faces.filter(face => face.kind === 'surface').reduce((sum, face) => sum + projectedArea(face.points), 0)).toBeCloseTo(20, 5)
})
test('validates roof bounds and section identity; deleting a floor removes its roof sections', () => {
    expect(roofConfigSchema.safeParse({ ...config('gable'), pitch: 90 }).success).toBe(false)
    const section = { id: 'one', floorId: 'upper', type: 'gable' as const, x: 2, z: 1, width: 4, depth: 4 }
    expect(roofConfigSchema.safeParse({ ...config('gable'), sections: [section, section] }).success).toBe(false)
    const plan = deleteDocumentFloor({ floors: [floor(), floor('upper', 2.7)], activeFloorId: 'upper', viewMode: 'single', showUnderlay: true,
        roof: { ...config('gable'), sections: [section] } }, 'upper')
    expect(plan.roof.sections).toEqual([])
})
