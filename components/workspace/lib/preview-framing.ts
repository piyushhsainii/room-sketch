import { Box3, MathUtils, Vector3 } from 'three'

export const overviewDirection = new Vector3(0, 1, 0.24)
const worldUp = new Vector3(0, 1, 0)
const emptyBounds = new Box3(new Vector3(-3, 0, -3), new Vector3(3, 0, 3))
const frameFill = 0.9

/** Fit all corners in the actual perspective viewport, including their depth offsets. */
export function fitPreviewCamera(bounds: Box3, direction: Vector3, fov: number, aspect: number) {
    const extents = bounds.isEmpty() ? emptyBounds : bounds
    const target = extents.getCenter(new Vector3())
    const backward = direction.clone().normalize()
    const right = new Vector3().crossVectors(worldUp, backward).normalize()
    const up = new Vector3().crossVectors(backward, right)
    const vertical = Math.tan(MathUtils.degToRad(fov / 2)) * frameFill
    const horizontal = vertical * aspect
    const corner = new Vector3()
    let distance = 3
    let farSide = 0
    for (const x of [extents.min.x, extents.max.x]) {
        for (const y of [extents.min.y, extents.max.y]) {
            for (const z of [extents.min.z, extents.max.z]) {
                corner.set(x, y, z).sub(target)
                const depth = corner.dot(backward)
                const halfFrame = Math.max(Math.abs(corner.dot(right)) / horizontal, Math.abs(corner.dot(up)) / vertical, 0.25)
                distance = Math.max(distance, depth + halfFrame)
                farSide = Math.max(farSide, -depth)
            }
        }
    }
    const span = extents.getSize(new Vector3()).length()
    const fogNear = Math.max(20, distance + farSide + Math.max(3, span * 0.12))
    return {
        target,
        position: target.clone().addScaledVector(backward, distance),
        distance,
        span,
        fogNear,
        fogFar: fogNear + Math.max(40, span),
    }
}
