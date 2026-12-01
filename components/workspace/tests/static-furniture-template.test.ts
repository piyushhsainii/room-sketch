import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { staticFurnitureTemplate } from '../lib/static-furniture-template'

const count = (root: Group | ReturnType<typeof staticFurnitureTemplate>) => { let n = 0; root.traverse(o => { if (o instanceof Mesh) n++ }); return n }
test('static batching reduces drawables while preserving nested transforms and source ownership', () => {
    const source = new Group(), material = new MeshStandardMaterial(), parent = new Group()
    source.position.set(5, 0, 3); parent.rotation.y = .4; parent.scale.set(2, 1, 1)
    for (let i = 0; i < 10; i++) { const mesh = new Mesh(new BoxGeometry(), material); mesh.position.set(i, i / 3, 1); parent.add(mesh) }
    source.add(parent); source.updateMatrixWorld(true)
    const before = new Box3().setFromObject(source), template = staticFurnitureTemplate(source)
    expect(count(template)).toBe(1)
    expect(count(source)).toBe(10)
    const after = new Box3().setFromObject(template)
    expect(before.min.distanceTo(after.min)).toBeLessThan(.00001)
    expect(before.max.distanceTo(after.max)).toBeLessThan(.00001)
    expect(staticFurnitureTemplate(source)).toBe(template)
    expect(template.clone(true)).not.toBe(template)
})

test('glass and different finish slots keep independent drawables', () => {
    const source = new Group(), glass = new MeshStandardMaterial({ transparent: true, opacity: .4 })
    source.add(new Mesh(new BoxGeometry(), glass), new Mesh(new BoxGeometry(), glass),
        new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: 'wood' })),
        new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: 'metal' })))
    expect(count(staticFurnitureTemplate(source))).toBe(4)
})

test('mirrored geometry and hidden pieces are preserved without incorrect winding or visibility', () => {
    const source = new Group(), material = new MeshStandardMaterial()
    const mirrored = new Mesh(new BoxGeometry(), material); mirrored.scale.x = -1
    const hidden = new Mesh(new BoxGeometry(), material); hidden.visible = false
    source.add(mirrored, hidden, new Mesh(new BoxGeometry(), material))
    const result = staticFurnitureTemplate(source)
    expect(count(result)).toBe(3)
    expect(new Box3().setFromObject(result).getSize(new Vector3()).x).toBe(1)
})
