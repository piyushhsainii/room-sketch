import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { REFERENCE_FURNITURE, referenceFurnitureTemplate } from '../lib/reference-furniture'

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
