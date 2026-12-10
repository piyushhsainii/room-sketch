import { isValidElement, type ReactElement } from 'react'
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import type { BufferGeometry } from 'three'

// Inspect the actual Room3D scene tree; material loaders need no WebGL here.
jest.mock('react', () => ({ ...jest.requireActual('react'), useEffect: () => undefined,
    useMemo: (factory: () => unknown) => factory(), useRef: () => ({ current: null }) }))
jest.mock('../objects/arch-header', () => ({ ArchHeader3D: () => null }))
jest.mock('../mesh/inspection-wall', () => ({ InspectionWall: () => null, sharedWallRuns: () => [] }))
jest.mock('../objects/floormat', () => ({ FloorMat: () => null }))
jest.mock('../mesh/wall-decor-mesh', () => ({ WallDecorMesh: () => null }))
jest.mock('../objects/wallmat', () => ({ WallMat: () => null }))
jest.mock('../objects/window-variant3d', () => ({ WindowVariant3D: () => null }))
jest.mock('../objects/door-variants', () => ({ DoorVariant3D: () => null }))
jest.mock('../objects/railing-3d', () => ({ Railing3D: () => null }))
jest.mock('@/lib/helpers', () => ({ makeClickVsDragHandlers: () => ({}) }))

import { Room3D } from '../3dRoom'
import { Railing3D } from '../objects/railing-3d'
import type { EditorRoom } from '../lib/constants'

type SceneElement = ReactElement<Record<string, any>>
function elements(node: unknown): SceneElement[] {
    if (Array.isArray(node)) return node.flatMap(elements)
    if (!isValidElement(node)) return []
    const element = node as SceneElement
    return [element, ...elements(element.props.children)]
}
const room: EditorRoom = { id: 'gallery', label: 'Gallery', x: 0, z: 0, width: 4, depth: 4, wallThickness: .2, wallType: 'railing' }
function renderSurface(value: EditorRoom, elevation: number, cutouts?: { x: number; z: number }[][]) {
    const tree = elements(Room3D({ room: value, roomHeight: 3.2, cutouts }))
    const floor = tree.find(element => element.type === 'mesh' && element.props.userData?.walkSurface)!
    const geometry = elements(floor).find(element => element.type === 'primitive')!.props.object as BufferGeometry
    const material = new MeshBasicMaterial({ side: DoubleSide })
    const mesh = new Mesh(geometry, material)
    mesh.position.fromArray(floor.props.position)
    const rotation = floor.props.rotation as [number, number, number]
    mesh.rotation.set(...rotation)
    const parent = new Group(); parent.position.y = elevation; parent.add(mesh); parent.updateMatrixWorld(true)
    return { tree, hit: (x: number, z: number) => new Raycaster(new Vector3(x, elevation + 1, z), new Vector3(0, -1, 0)).intersectObject(mesh),
        dispose: () => { geometry.dispose(); material.dispose() } }
}

test.each([0, 3.2, 6.8])('gallery railings start on their own floor at elevation %s', elevation => {
    const surface = renderSurface(room, elevation)
    const groups = surface.tree.filter(element => element.type === 'group' && elements(element.props.children).some(child => child.type === Railing3D))
        .filter(element => element.props.userData?.walkBlocker)
    expect(groups).toHaveLength(4)
    for (const group of groups) {
        const rail = elements(group.props.children).find(element => element.type === Railing3D)!
        for (const end of [rail.props.from, rail.props.to]) {
            expect(elevation + group.props.position[1] + end[1]).toBeCloseTo(elevation)
        }
        expect(rail.props.height).toBe(.9)
    }
    expect(surface.hit(.1, 2)[0].point.y).toBeCloseTo(elevation + .002)
    surface.dispose()
})

test.each(['solid', 'open', 'railing'] as const)('%s rooms cover thresholds up to their authored boundary', wallType => {
    const a = renderSurface({ ...room, wallType }, 3.2)
    const b = renderSurface({ ...room, id: 'neighbor', x: 4, wallType, wallThickness: .3 }, 3.2)
    expect(a.hit(3.95, 2)).not.toHaveLength(0)
    expect(b.hit(4.05, 2)).not.toHaveLength(0)
    // No expansion beyond either authored rectangle.
    expect(a.hit(4.05, 2)).toHaveLength(0)
    expect(b.hit(3.95, 2)).toHaveLength(0)
    a.dispose(); b.dispose()
})

test('upper-floor atria, edge cutouts and deliberate space between rooms remain empty', () => {
    const cuts = [[{ x: 1, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 2 }, { x: 1, z: 2 }],
        [{ x: 3.5, z: 2.5 }, { x: 4.5, z: 2.5 }, { x: 4.5, z: 3.5 }, { x: 3.5, z: 3.5 }]]
    const a = renderSurface(room, 6.8, cuts)
    const b = renderSurface({ ...room, id: 'setback', x: 5 }, 6.8)
    expect(a.hit(1.5, 1.5)).toHaveLength(0)
    expect(a.hit(3.9, 3)).toHaveLength(0)
    expect(a.hit(.05, 2)).not.toHaveLength(0)
    expect(a.hit(4.5, 2)).toHaveLength(0)
    expect(b.hit(4.5, 2)).toHaveLength(0)
    a.dispose(); b.dispose()
})
