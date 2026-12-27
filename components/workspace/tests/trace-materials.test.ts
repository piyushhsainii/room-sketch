import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three'
import { traceParts } from '../lib/trace-materials'

test.each([true,false])('trace snapshots preserve wall slots, transform and source buffers, indexed=%s', indexed => {
    const box = new BoxGeometry()
    const geometry = indexed ? box : box.toNonIndexed()
    const materials = Array.from({length:6},() => new MeshStandardMaterial())
    const wall = new Mesh(geometry,materials)
    wall.position.set(4,1,3)
    wall.updateMatrixWorld()
    const parts = traceParts(wall)
    expect(parts).toHaveLength(6)
    parts.forEach((part,i) => {
        expect(part.material).toBe(materials[i])
        expect(part.matrixWorld.equals(wall.matrixWorld)).toBe(true)
        expect(part.geometry.index!.count).toBe(6)
        expect(part.geometry.attributes.position).toBe(geometry.attributes.position)
        expect(part.geometry.index!.getX(0)).toBe(indexed ? i*4 : i*6)
    })
    expect(wall.geometry.groups).toHaveLength(6)
    materials[1].visible = false
    geometry.setDrawRange(0,18)
    expect(traceParts(wall).map(part=>part.material)).toEqual([materials[0],materials[2]])
    const stage = new Mesh(box,materials[0])
    expect(traceParts(stage)[0]).toBe(stage)
})
