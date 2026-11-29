import { Vector3 } from 'three'
import { stairCutoutFootprint } from '../lib/stairs-constants'

test.each([0, Math.PI / 4, Math.PI / 2, Math.PI])('stair cutouts follow the rendered heading %s', rotation => {
    const s = { id: 'stair', type: 'stairs-l' as const, x: 3, z: 2, width: 3, depth: 4, rotation, openingOffset: 0 }
    const actual = stairCutoutFootprint(s)
    const expected = [[-1.5, -2], [1.5, -2], [1.5, 2], [-1.5, 2]].map(([x, z]) =>
        new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), rotation).add(new Vector3(4.5, 0, 4)))
    expected.forEach((p, i) => { expect(actual[i].x).toBeCloseTo(p.x); expect(actual[i].z).toBeCloseTo(p.z) })
})
