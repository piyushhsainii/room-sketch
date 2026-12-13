import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { furnitureBatches, mountFurnitureBatch } from '../lib/furniture-batches'
import type { PlacedFurniture } from '../lib/furniture-constants'

const chair = (index: number): PlacedFurniture => ({
    id: String(index), type: 'studio_chair_woven', x: (index % 10) * .5, z: Math.floor(index / 10) * .5,
    scale: 1, rotation: 0,
})

test('100 matching chairs submit one batch per mesh, with full instance placement', () => {
    const items = Array.from({ length: 100 }, (_, index) => chair(index))
    const { singles, batches } = furnitureBatches(items, true)
    expect(singles).toHaveLength(0)
    expect(batches).toHaveLength(1)
    const group = new Group()
    const source = new Group()
    group.add(source)
    const geometry = new BoxGeometry()
    const seat = new MeshStandardMaterial({ color: 'red' })
    const frame = new MeshStandardMaterial({ color: 'white' })
    source.add(new Mesh(geometry, seat), new Mesh(geometry, frame))
    const remove = mountFurnitureBatch(group, source, batches[0][1], 0)!
    const draws = group.children.filter(node => node instanceof InstancedMesh)
    expect(draws).toHaveLength(2)
    const mesh = draws[0] as InstancedMesh
    expect(mesh.count).toBe(100)
    expect(mesh.material).toBe(seat)
    expect(source.visible).toBe(false)
    const matrix = new Matrix4()
    mesh.getMatrixAt(99, matrix)
    expect(new Vector3().setFromMatrixPosition(matrix)).toEqual(new Vector3(4.5, 0, 4.5))
    remove()
    expect(group.children).toEqual([source])
    expect(source.visible).toBe(true)
})

test('custom finishes, editing mode, and distant items use separate draw paths', () => {
    const items = [chair(0), chair(1), { ...chair(2), x: 10 }, { ...chair(3), materialTint: '#FFFFFF' }]
    expect(furnitureBatches(items, false).singles).toEqual(items)
    const { singles, batches } = furnitureBatches(items, true)
    expect(singles.map(item => item.id).sort()).toEqual(['2', '3'])
    expect(batches[0][1]).toEqual(items.slice(0, 2))
})

test('translucent meshes retain individual rendering for correct draw sorting', () => {
    const group = new Group(), source = new Group()
    source.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ transparent: true })))
    group.add(source)
    expect(mountFurnitureBatch(group, source, [chair(0), chair(1)], 0)).toBeUndefined()
    expect(source.visible).toBe(true)
})
