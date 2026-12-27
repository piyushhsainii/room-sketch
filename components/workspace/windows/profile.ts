import { BufferGeometry, Float32BufferAttribute } from 'three'

// A continuous mitred profile. Sweep a rectangular ring from the outside
// corner, across the bevel and sloping bead, down into the glass rebate.
// Both faces are finished because the editor can view either side.
export function windowProfile(width: number, height: number, rim: number, depth: number) {
    const half = depth / 2
    const bevel = Math.min(.002, rim * .1)
    // Slim moving sashes need only a sloped lip, without a second step.
    const front = depth <= .03 ? [
        [0, half], [rim * .72, half], [rim, half * .45],
    ] : [
        [0, half - bevel], [bevel, half],
        [rim * .66, half], [rim * .7, half - bevel],
        [rim * .7, half * .74], [rim * .92, half * .54], [rim, half * .35],
    ]
    const profile = [...front, ...front.map(([r, z]) => [r, -z]).reverse()]
    const positions: number[] = [], uv: number[] = [], indices: number[] = []
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (let i = 0; i < profile.length; i++) {
        const a = profile[i], b = profile[(i + 1) % profile.length]
        for (let j = 0; j < 4; j++) {
            const start = positions.length / 3
            const left = corners[j], right = corners[(j + 1) % 4]
            // Split the vertices between faces for crisp, flat normals.
            for (const [[x, y], [r, z]] of [[left, a], [right, a], [right, b], [left, b]]) {
                positions.push(x * (width / 2 - r), y * (height / 2 - r), z)
            }
            uv.push(0, 0, 1, 0, 1, 1, 0, 1)
            indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
        }
    }
    const geometry = new BufferGeometry()
    geometry.userData.windowProfile = [width, height, rim, depth].join(',')
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
}

// Track centres leave 5 mm clearance between the two 30 mm sashes.
export const sashTrack = .0175

export function hungSashCenter(height: number, amount: number, double: boolean, top: boolean) {
    const travel = double ? .4 : top ? 0 : .88
    return (top ? 1 : -1) * height * (.5 - travel * amount)
}
