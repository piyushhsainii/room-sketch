import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, MeshStandardMaterial } from 'three'
import { buildSlabGeometry } from '../lib/slab-geometry'
import { refreshMaterialTransparency } from '../lib/material-transparency'

const room = { x: 5, z: 0, width: 2, depth: 6 }
const hole = [{ x: 5.12, z: 1 }, { x: 5.97, z: 1 }, { x: 5.97, z: 4.8 }, { x: 5.12, z: 4.8 }]
function surfaceArea(geometry: ReturnType<typeof buildSlabGeometry>) {
    const p = geometry.getAttribute('position'); let result = 0
    for (let i = 0; i < p.count; i += 3) result += Math.abs((p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) -
        (p.getX(i + 2) - p.getX(i)) * (p.getY(i + 1) - p.getY(i))) / 2
    return result
}
test.each(['floor', 'ceiling'] as const)('edge-crossing stair opening stays clear through the %s', facing => {
    const geometry = buildSlabGeometry(room, [hole], .15, facing)
    const material = new MeshBasicMaterial({ side: DoubleSide }), mesh = new Mesh(geometry, material)
    mesh.rotation.x = facing === 'floor' ? -Math.PI / 2 : Math.PI / 2
    mesh.position.set(6, 2.7, 3); mesh.updateMatrixWorld(true)
    const ray = new Raycaster(new Vector3(5.545, 3, 2), new Vector3(0, -1, 0))
    expect(ray.intersectObject(mesh)).toHaveLength(0)
    ray.ray.origin.x = 6.4
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0)
    expect(surfaceArea(geometry)).toBeCloseTo(1.7 * 5.7 - .82 * 3.8, 5)
    geometry.dispose(); material.dispose()
})
test('overlapping cuts are subtracted once and a covering cut removes the whole slab', () => {
    const once = buildSlabGeometry(room, [hole]), twice = buildSlabGeometry(room, [hole, hole])
    expect(surfaceArea(twice)).toBeCloseTo(surfaceArea(once), 5)
    const covered = buildSlabGeometry(room, [[{ x: 0, z: -1 }, { x: 10, z: -1 }, { x: 10, z: 10 }, { x: 0, z: 10 }]])
    expect(covered.getAttribute('position').count).toBe(0)
    once.dispose(); twice.dispose(); covered.dispose()
})
test('concave openings that meet the slab boundary form a notch', () => {
    const geometry = buildSlabGeometry({ x: 0, z: 0, width: 4, depth: 4 }, [[{ x: 0, z: 0 }, { x: 3, z: 0 },
        { x: 3, z: 1 }, { x: 1, z: 1 }, { x: 1, z: 3 }, { x: 0, z: 3 }]])
    expect(surfaceArea(geometry)).toBeCloseTo(11)
    geometry.dispose()
})
test('Solid to X-Ray recompiles the opaque material program; the opacity slider only changes uniforms', () => {
    const material = new MeshStandardMaterial()
    refreshMaterialTransparency(material); const solidVersion = material.version
    material.transparent = true; material.opacity = .24; material.depthWrite = false
    refreshMaterialTransparency(material)
    expect(material.version).toBeGreaterThan(solidVersion)
    const xrayVersion = material.version
    material.opacity = .5; refreshMaterialTransparency(material)
    expect(material.version).toBe(xrayVersion)
    material.transparent = false; material.opacity = 1; material.depthWrite = true; refreshMaterialTransparency(material)
    expect(material.version).toBeGreaterThan(xrayVersion)
    material.dispose()
})
