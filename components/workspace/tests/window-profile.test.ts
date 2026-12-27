import { Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { windowProfile, sashTrack, hungSashCenter } from '../windows/profile'
import { glassMat } from '../windows/materials'

test.each([
    [1.6, 1.2, .07, .08, 112],
    [.4, .5, .035, .03, 48],
    [.17, .17, .07, .05, 112],
])('frame %s by %s seals the jamb while keeping the aperture clear', (width, height, rim, depth, budget) => {
    const geometry = windowProfile(width, height, rim, depth)
    const mesh = new Mesh(geometry, new MeshStandardMaterial())
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(budget)
    expect(geometry.groups).toHaveLength(0)
    for (const sign of [1, -1]) {
        const hit = (x: number, y: number) => new Raycaster(
            new Vector3(x, y, sign), new Vector3(0, 0, -sign)
        ).intersectObject(mesh)[0]
        expect(hit(0, 0)).toBeUndefined()
        expect(hit(width / 2 - rim - .001, 0)).toBeUndefined()
        const face = hit(width / 2 - rim / 2, 0)
        expect(face.point.z).toBeCloseTo(sign * depth / 2)
        expect(Math.abs(hit(width / 2 - rim + .001, 0).point.z)).toBeLessThan(depth / 2)
        expect(hit(0, height / 2 - .001)).toBeDefined()
        expect(hit(0, -height / 2 + .001)).toBeDefined()
        expect(hit(-width / 2 + .001, 0)).toBeDefined()
    }
    geometry.dispose()
    mesh.material.dispose()
})

test('hung sashes start closed, stay on separate tracks and stop inside their frame', () => {
    expect(sashTrack * 2).toBeGreaterThan(.03)
    expect(sashTrack + .015).toBeLessThan(.04)
    for (const double of [false, true]) {
        expect(hungSashCenter(1, 0, double, true)).toBe(.5)
        expect(hungSashCenter(1, 0, double, false)).toBe(-.5)
        expect(hungSashCenter(1, 1, double, true)).toBeCloseTo(double ? .1 : .5)
        expect(hungSashCenter(1, 1, double, false)).toBeCloseTo(double ? -.1 : .38)
    }
})

test.each(['clear', 'smoked', 'frosted'] as const)('%s glass uses a single pass and removes preview tint for tracing', finish => {
    const preview = glassMat(.5, finish, true).props
    expect(preview.forceSinglePass).toBe(true)
    expect(preview.vertexColors).toBe(true)
    expect(preview.depthWrite).toBe(false)
    expect(preview.userData.pathTracingGlass).toMatchObject({ opacity: .5, vertexColors: false })
    expect(glassMat(.5, finish, false).props.vertexColors).toBe(false)
})
