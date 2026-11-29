import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { fitPreviewCamera, overviewDirection } from '../lib/preview-framing'

test.each([
    ['fortress split view', [60, 6, 50], 1.2],
    ['fortress narrow split view', [60, 6, 50], 0.65],
    ['small furnished room', [4, 2.7, 5], 1.4],
    ['stacked building', [12, 22, 10], 1.1],
] as const)('%s fills the preview without clipping or falling into fog', (_, dimensions, aspect) => {
    const min = new Vector3(18, -3, -30)
    const max = min.clone().add(new Vector3(...dimensions))
    const bounds = new Box3(min, max)
    const view = fitPreviewCamera(bounds, overviewDirection, 45, aspect)
    const camera = new PerspectiveCamera(45, aspect, 0.1, 1000)
    camera.position.copy(view.position)
    camera.lookAt(view.target)
    camera.updateMatrixWorld()
    let largestProjectedCoordinate = 0
    for (const x of [min.x, max.x]) {
        for (const y of [min.y, max.y]) {
            for (const z of [min.z, max.z]) {
                const corner = new Vector3(x, y, z)
                const depth = -corner.clone().applyMatrix4(camera.matrixWorldInverse).z
                const projected = corner.project(camera)
                expect(depth).toBeLessThan(view.fogNear)
                expect(projected.z).toBeGreaterThan(-1)
                expect(projected.z).toBeLessThan(1)
                largestProjectedCoordinate = Math.max(largestProjectedCoordinate, Math.abs(projected.x), Math.abs(projected.y))
            }
        }
    }
    expect(largestProjectedCoordinate).toBeCloseTo(0.9)
    expect(view.fogFar).toBeGreaterThan(view.fogNear)
    if (aspect === 1.2) expect(view.distance).toBeLessThan(60 * 1.6)
})

test('an empty preview uses a finite camera and fog range', () => {
    const view = fitPreviewCamera(new Box3(), overviewDirection, 45, 1)
    expect(view.target.toArray()).toEqual([0, 0, 0])
    expect(view.position.toArray().every(Number.isFinite)).toBe(true)
    expect(view.fogFar).toBeGreaterThan(view.fogNear)
})
