import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { REFERENCE_FURNITURE, referenceFurnitureTemplate } from '../lib/reference-furniture'

test('vanity keeps its footprint and has an open ceramic bowl with an upward facing floor', () => {
    const vanity = referenceFurnitureTemplate('commode')
    const size = new Box3().setFromObject(vanity).getSize(new Vector3())
    expect(size.x).toBeCloseTo(.82, 5)
    expect(size.y).toBeCloseTo(.792, 5)
    expect(size.z).toBeCloseTo(.499, 5)
    expect(vanity.children).toHaveLength(4)
    const bowl = vanity.getObjectByName('Vessel basin') as Mesh
    const { position, normal } = bowl.geometry.attributes
    const floor = new Vector3()
    let rim = 0, inside = false
    for (let i = 0; i < position.count; i++) {
        const point = new Vector3().fromBufferAttribute(position, i)
        rim = Math.max(rim, point.y)
        if (normal.getY(i) > .98 && Math.hypot(point.x, point.z) < .03) floor.copy(point)
        if (normal.getX(i) * point.x + normal.getZ(i) * point.z < -.12) inside = true
    }
    expect(inside).toBe(true)
    expect(floor.y).toBeCloseTo(.011, 5)
    expect(rim - floor.y).toBeCloseTo(.081, 5)
    expect(position.count / 3).toBeLessThanOrEqual(1200)
})

test('cabinet door bevels share the cabinet finish without subdividing every piece of trim', () => {
    const cabinet = referenceFurnitureTemplate('kitchen_cabinet_base')
    const doors = cabinet.children.find(node => node instanceof Mesh && node.material.name === 'cabinet') as Mesh
    const { position, normal } = doors.geometry.attributes
    // The door extends past the carcass in +Z. Its rounded edges have oblique normals.
    let beveled = false
    for (let i = 0; i < position.count; i++) {
        if (position.getZ(i) > .31 && normal.getZ(i) > .3 && normal.getZ(i) < .95) beveled = true
    }
    expect(beveled).toBe(true)
    expect(position.count / 3).toBeLessThanOrEqual(420)
    expect(cabinet.children).toHaveLength(4)
})

test.each([...REFERENCE_FURNITURE])('%s has finite grounded geometry, bounded draw calls, and reusable templates', type => {
    const model = referenceFurnitureTemplate(type)
    const bounds = new Box3().setFromObject(model), size = bounds.getSize(new Vector3())
    expect(bounds.min.y).toBeCloseTo(0, 5)
    expect(bounds.getCenter(new Vector3()).x).toBeCloseTo(0, 5)
    expect(bounds.getCenter(new Vector3()).z).toBeCloseTo(0, 5)
    expect(size.toArray().every(value => Number.isFinite(value) && value > .1 && value < 3)).toBe(true)
    let meshes = 0
    model.traverse(node => {
        if (!(node instanceof Mesh)) return
        meshes++
        expect(node.material).toBeInstanceOf(MeshStandardMaterial)
        expect(node.castShadow && node.receiveShadow).toBe(true)
        expect(Array.from(node.geometry.attributes.position.array).every(Number.isFinite)).toBe(true)
    })
    expect(meshes).toBeLessThanOrEqual(8)
    expect(referenceFurnitureTemplate(type)).toBe(model)
})

test.each(['sofa', 'single_sofa', 'lounge_recliner', 'chair', 'desk_chair'])('%s backrest follows the plan front edge at -Z', type => {
    const model = referenceFurnitureTemplate(type), bounds = new Box3().setFromObject(model)
    model.updateMatrixWorld(true)
    let zSum = 0, count = 0
    model.traverse(node => {
        if (!(node instanceof Mesh)) return
        const points = node.geometry.attributes.position
        for (let i = 0; i < points.count; i++) {
            const point = new Vector3().fromBufferAttribute(points, i).applyMatrix4(node.matrixWorld)
            if (point.y > bounds.max.y * .87) { zSum += point.z; count++ }
        }
    })
    expect(count).toBeGreaterThan(0)
    expect(zSum / count).toBeGreaterThan(0)
})

// The exposed casing must not share the body’s horizontal planes.
test.each(['kitchen_fridge', 'kitchen_dishwasher'])('%s casing does not overlap the exposed body top', type => {
    const model = referenceFurnitureTemplate(type)
    model.updateMatrixWorld(true)
    const body = new Box3(), casing = new Box3()
    model.traverse(node => {
        if (!(node instanceof Mesh)) return
        const material = node.material as MeshStandardMaterial
        if (material.name === 'metal') body.union(new Box3().setFromObject(node))
        if (material.name === 'steel') casing.union(new Box3().setFromObject(node))
    })
    expect(casing.max.y).toBeLessThan(body.max.y - .001)
    expect(casing.min.y).toBeGreaterThan(body.min.y + .001)
})
