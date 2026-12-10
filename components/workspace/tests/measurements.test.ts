import { formatLength, isDisplayUnit } from '../lib/measurement-units'
import { layoutDimensions, measurementEdges } from '../lib/measurement-overlay'
import type { FloorPlanState } from '../lib/constants'

describe('display units preserve metre geometry', () => {
    test.each([
        [1, 'm', '1.00 m'], [1, 'cm', '100 cm'], [1, 'mm', '1000 mm'],
        [0.0254, 'ft-in', '0′ 1″'], [0.3048, 'ft-in', '1′ 0″'],
        [1, 'ft-in', '3′ 3.375″'], [0.30479, 'ft-in', '1′ 0″'],
        [0, 'ft-in', '0′ 0″'], [-1, 'cm', '−100 cm'],
    ] as const)('%s metres in %s', (value, unit, expected) => {
        expect(formatLength(value, unit)).toBe(expected)
    })
    test('rejects stale preferences and invalid numeric labels', () => {
        expect(isDisplayUnit('yards')).toBe(false)
        expect(isDisplayUnit('mm')).toBe(true)
        expect(formatLength(NaN)).toBe('—')
    })
})

const plan = {
    rooms: [{ id: 'room', x: 2, z: 2, width: 4, depth: 3 }],
    lineNodes: [{ id: 'a', x: 2, z: 2 }, { id: 'b', x: 6, z: 2 }, { id: 'c', x: 6, z: 5 }],
    lineSegments: [{ id: 'wall', nodeIds: ['a', 'b', 'c'], closed: true }],
} as FloorPlanState
const project = (x: number, z: number) => ({ x: x * 50, y: z * 50 })

test('measures closing and diagonal walls, deduplicates identical room edges without mutating geometry', () => {
    const before = JSON.stringify(plan)
    const edges = measurementEdges(plan, project)
    expect(edges.map(e => e.metres)).toEqual([4, 3, 3, 5])
    for (const unit of ['m', 'cm', 'mm', 'ft-in'] as const) {
        const result = layoutDimensions(edges, unit, text => text.length * 7, 800, 600)
        expect(result.length).toBe(4)
    }
    expect(JSON.stringify(plan)).toBe(before)
})

test('dense dimensions occupy separate lanes and never overlap titles or each other', () => {
    const edge = { a: { x: 100, y: 200 }, b: { x: 400, y: 200 }, metres: 6 }
    const obstacle = { x: 190, y: 160, w: 120, h: 30 }
    const result = layoutDimensions(Array(20).fill(edge), 'mm', text => text.length * 7, 500, 400, [obstacle])
    expect(result.length).toBeGreaterThan(0)
    expect(result.length).toBeLessThan(20)
    const boxes = [obstacle, ...result.map(d => d.label)]
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j]
        expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false)
    }
})

test('clips labels to the viewport and omits tiny walls until zoomed in', () => {
    const result = layoutDimensions([
        { a: { x: 0, y: 0 }, b: { x: 5, y: 0 }, metres: 1 },
        { a: { x: 10, y: 10 }, b: { x: 190, y: 10 }, metres: 4 },
    ], 'ft-in', text => text.length * 7, 200, 120)
    expect(result).toHaveLength(1)
    expect(result[0].label.y).toBeGreaterThanOrEqual(4)
})
