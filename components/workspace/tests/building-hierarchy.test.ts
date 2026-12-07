import { DEFAULT_FP } from '../lib/constants'
import type { Floor } from '../lib/floor-data'
import { buildBuildingHierarchy, filterBuildingHierarchy } from '../lib/building-hierarchy'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SceneGraphPanel } from '../objects/scene-graph'

function floor(): Floor {
    return { id: 'ground', label: 'Ground floor', order: 0, elevation: 0, visible: true, state: {
        ...structuredClone(DEFAULT_FP), rooms: [{ id: 'living', label: 'Living room', x: 0, z: 0, width: 4, depth: 4 }],
        furniture: [{ id: 'sofa', type: 'sofa', x: 2, z: 2, rotation: 0, scale: 1 }, { id: 'outside', type: 'sofa', x: 10, z: 10, rotation: 0, scale: 1 }],
    } }
}

test('building browser groups walls and furniture under rooms and retains unassigned objects', () => {
    const tree = buildBuildingHierarchy([floor()])
    const living = tree[0].children![0]
    expect(living.entityId).toBe('living')
    expect(living.children!.map(c => c.entityId)).toEqual(['living::wall::north', 'living::wall::east', 'living::wall::south', 'living::wall::west', 'sofa'])
    expect(tree[0].children![1].children![0].entityId).toBe('outside')
})

test('search retains parent context and floor selection identity, including repeated IDs across floors', () => {
    const ground = floor(), upper = { ...floor(), id: 'upper', label: 'Upper floor', order: 1, elevation: 3 }
    const tree = buildBuildingHierarchy([upper, ground])
    expect(tree.map(f => f.floorId)).toEqual(['ground', 'upper'])
    const results = filterBuildingHierarchy(tree, 'north wall')
    expect(results[1].children![0].children![0]).toMatchObject({ entityId: 'living::wall::north', floorId: 'upper' })
    expect(filterBuildingHierarchy(tree, 'no such room')).toEqual([])
    expect(filterBuildingHierarchy(tree, 'Living room')[0].children![0].children).toHaveLength(5)
})

test('polygon rooms own their walls, hosted openings and contained furniture', () => {
    const f = floor()
    f.state.rooms = []
    f.state.lineNodes = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }, { id: 'c', x: 4, z: 4 }, { id: 'd', x: 0, z: 4 }]
    f.state.closedShapes = [{ id: 'polygon', label: 'Studio', nodeIds: ['a', 'b', 'c', 'd'] }]
    f.state.lineSegments = [{ id: 'wall', nodeIds: ['a', 'b'], thickness: .15, closed: false }]
    const room = buildBuildingHierarchy([f])[0].children![0]
    expect(room.label).toBe('Studio')
    expect(room.children!.map(c => c.entityId)).toEqual(['wall', 'sofa'])
})

test('browser renders selected room ancestry, searchable controls and floor-specific selection', () => {
    const html = renderToStaticMarkup(createElement(SceneGraphPanel, {
        floors: [floor()], activeFloorId: 'ground', selectedId: 'sofa', onSelect: () => {}, onSelectFloor: () => {},
    }))
    expect(html).toContain('aria-label="Building browser"')
    expect(html).toContain('aria-label="Search building objects"')
    expect(html).toContain('Living room')
    expect(html).toContain('North wall')
    expect(html).toContain('aria-pressed="true"')
})
