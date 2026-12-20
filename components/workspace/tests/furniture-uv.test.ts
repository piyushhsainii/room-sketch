import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector2 } from 'three'
import { furnitureRepeat, mapFurnitureUV } from '../lib/furniture-uv'

it.each([true, false])('maps fitted upholstery in metres with existing UVs = %s', hasUV => {
    const source = new BoxGeometry(1, 1, 1)
    if (!hasUV) source.deleteAttribute('uv')
    const seat = new Mesh(source, new MeshStandardMaterial({ name: 'upholstery' }))
    seat.material.userData.metricFinish = true
    const legs = new Mesh(source, new MeshStandardMaterial({ name: 'metal' }))
    const restore = mapFurnitureUV(new Group().add(seat, legs), [2, 1, .5])

    expect(legs.geometry).toBe(source)
    expect(source.hasAttribute('uv')).toBe(hasUV)
    expect(seat.geometry.index).toBeNull()
    const uv = seat.geometry.getAttribute('uv')
    let area = 0
    for (let i = 0; i < uv.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(j => new Vector2(uv.getX(i + j), uv.getY(i + j)))
        const triangle = Math.abs(b.sub(a).cross(c.sub(a))) / 2
        expect(triangle).toBeGreaterThan(0)
        area += triangle
    }
    expect(area).toBeCloseTo(2 * (2 + 1 + .5))
    restore()
    expect(seat.geometry).toBe(source)
})

test('moving and rotating a piece keeps fitted UVs fixed across nested parts', () => {
    const root = new Group(), group = new Group()
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    mesh.material.userData.metricFinish = true
    root.add(group)
    group.scale.set(2, 1, 1)
    group.add(mesh)
    const release = mapFurnitureUV(root, [1, 1, 1], true)
    const before = Array.from(mesh.geometry.getAttribute('uv').array)
    expect(Math.max(...before)).toBe(1)
    release()
    root.position.set(10, 2, 40)
    root.rotation.y = .78
    mapFurnitureUV(root, [1, 1, 1], true)
    expect(Array.from(mesh.geometry.getAttribute('uv').array)).toEqual(before)
})

test('uniform authored UVs retain their islands and orientation at metric scale', () => {
    const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial())
    mesh.material.userData.metricFinish = true
    const original = mesh.geometry
    mapFurnitureUV(new Group().add(mesh), [1, 1, 1])
    expect(mesh.geometry.index).not.toBeNull()
    expect(Array.from(mesh.geometry.getAttribute('uv').array))
        .toEqual(Array.from(original.getAttribute('uv').array, value => value * 2))
})

test('larger finish tiles reduce repetition independently of asset dimensions', () => {
    const fabric = { category: 'fabric' }
    expect(furnitureRepeat(fabric)).toBeGreaterThan(furnitureRepeat({ category: 'wood' }))
    expect(furnitureRepeat(fabric, 2)).toBe(furnitureRepeat(fabric) / 2)
    expect(furnitureRepeat(fabric, 1, 7)).toBe(7)
})

