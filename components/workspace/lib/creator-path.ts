import { Spherical, Vector3 } from 'three'
import type { CameraView } from './camera'

export type Pose = Pick<CameraView, 'position' | 'target'>

// Orbit around a moving subject so opposite views cannot pass through it.
export function creatorPose(views: Pose[], progress: number): Pose {
    if (!views.length) throw new Error('Add a view first')
    if (progress <= 0 || views.length === 1) return views[0]
    if (progress >= 1) return views[views.length - 1]
    const cursor = progress * (views.length - 1)
    const index = Math.floor(cursor)
    const fraction = cursor - index
    const t = fraction * fraction * (3 - 2 * fraction)
    const start = views[index], end = views[index + 1]
    const orbit = (v: Pose) => new Spherical().setFromVector3(
        new Vector3(...v.position).sub(new Vector3(...v.target)))
    const a = orbit(start), b = orbit(end)
    const angle = b.theta - a.theta
    const target = new Vector3(...start.target).lerp(new Vector3(...end.target), t)
    const position = new Vector3().setFromSphericalCoords(
        a.radius + (b.radius - a.radius) * t,
        a.phi + (b.phi - a.phi) * t,
        a.theta + Math.atan2(Math.sin(angle), Math.cos(angle)) * t
    ).add(target)
    return { position: position.toArray(), target: target.toArray() }
}
