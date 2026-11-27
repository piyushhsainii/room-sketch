import { BoxGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { createWalkCollision } from '../lib/walk-collision'

function wall(x: number, width: number, y = 1.4) {
    const mesh = new Mesh(new BoxGeometry(width, 2.8, .15), new MeshBasicMaterial())
    mesh.position.set(x, y, 0)
    mesh.updateMatrixWorld()
    return mesh
}

test('a long frame cannot carry the camera through a solid wall', () => {
    const obstacle = wall(0, 5)
    const position = new Vector3(0, 1.6, 1)
    createWalkCollision()(position, 0, 0, -3, [obstacle])
    expect(position.z).toBeCloseTo(.265)
})

test('the sweep passes a doorway and slides along a wall on a diagonal approach', () => {
    const scene = [wall(-1.6, 2.2), wall(1.6, 2.2)]
    const collide = createWalkCollision()
    const through = new Vector3(0, 1.6, 1)
    collide(through, 0, 0, -2, scene)
    expect(through.z).toBe(-1)
    const alongside = new Vector3(1.5, 1.6, .8)
    collide(alongside, 0, .45, -1.2, scene)
    expect(alongside.x).toBeCloseTo(1.95)
    expect(alongside.z).toBeGreaterThan(.075)
})
