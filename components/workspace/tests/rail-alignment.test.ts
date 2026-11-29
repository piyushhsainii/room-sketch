import type { ReactElement } from 'react'
import { Euler, Vector3 } from 'three'

// Inspect the R3F elements before WebGL mounting.
jest.mock('react', () => ({
    ...jest.requireActual('react'),
    useEffect: () => undefined,
    useMemo: (factory: () => unknown) => factory(),
}))

import { Railing3D } from '../objects/railing-3d'

type Point = [number, number, number]
type MeshProps = {
    position: Point
    rotation?: Point
    children: [ReactElement<{ args: Point }>, ReactElement]
}

test.each<[Point, Point]>([
    [[0, 0, 0], [0, 2.7, 3.6]],
    [[4, 1.35, 0], [0, 2.7, 0]],
    [[2, 1.35, 4], [2, 2.7, 0]],
])('sloped handrail ends are vertically above the flight endpoints', (from, to) => {
    const height = 0.9
    const result = Railing3D({ from, to, height }) as ReactElement<{
        position: Point
        rotation: Point
        children: [ReactElement<MeshProps>, ReactElement<MeshProps>, ReactElement<MeshProps>[]]
    }>
    const [railElement, , posts] = result.props.children
    const rail = railElement.props
    const length = rail.children[0].props.args[2]
    const endpoint = (sign: number) => new Vector3(0, 0, sign * length / 2)
        .applyEuler(new Euler(...rail.rotation!))
        .add(new Vector3(...rail.position))
        .applyEuler(new Euler(...result.props.rotation))
        .add(new Vector3(...result.props.position))

    expect(endpoint(-1).distanceTo(new Vector3(from[0], from[1] + height, from[2]))).toBeLessThan(1e-8)
    expect(endpoint(1).distanceTo(new Vector3(to[0], to[1] + height, to[2]))).toBeLessThan(1e-8)
    expect(posts.every(post => post.props.rotation === undefined)).toBe(true)
})
