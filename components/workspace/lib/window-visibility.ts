import { Box3, Ray, Vector3, Vector4 } from 'three'
import type { DaylightWindow } from './daylight'
import { getFurnitureFootprintFor, type PlacedFurniture } from './furniture-constants'

/** Four low-frequency visibility samples, each averaging three rays across
 * the opening. Only tall fitted items with known height can mask the sky.
 * The result modulates diffuse fill, never direct illumination or shadows. */
export function windowVisibility(window: DaylightWindow, furniture: PlacedFurniture[]) {
    const [left, right, top, bottom] = window.containment.bounds
    const blockers: Box3[] = []
    for (const item of furniture) {
        if (item.x < left || item.x > right || item.z < top || item.z > bottom) continue
        const height = (item.targetHeight ?? 0) * (item.scale ?? 1)
        const base = item.heightOffset ?? 0
        if (height < 1.25 || base > .2) continue
        const { w, d } = getFurnitureFootprintFor(item)
        const c = Math.abs(Math.cos(item.rotation)), s = Math.abs(Math.sin(item.rotation))
        const x = (w * c + d * s) / 2, z = (d * c + w * s) / 2
        blockers.push(new Box3(new Vector3(item.x - x, base, item.z - z), new Vector3(item.x + x, base + height, item.z + z)))
        if (blockers.length === 32) break
    }
    const samples = new Vector4(1, 1, 1, 1)
    if (!blockers.length) return samples
    const ray = new Ray(), hit = new Vector3(), receiver = new Vector3()
    for (let i = 0; i < 4; i++) {
        receiver.set(left + (right - left) * (i % 2 ? .8 : .2), 1, top + (bottom - top) * (i < 2 ? .2 : .8))
        let blocked = 0
        for (const fraction of [-.33, 0, .33]) {
            ray.origin.copy(window.position)
            ray.origin.x += window.dz * window.width * fraction
            ray.origin.z -= window.dx * window.width * fraction
            const maxDistance = ray.origin.distanceToSquared(receiver)
            ray.direction.subVectors(receiver, ray.origin).normalize()
            if (blockers.some(box => ray.intersectBox(box, hit) && ray.origin.distanceToSquared(hit) < maxDistance)) blocked++
        }
        samples.setComponent(i, 1 - .15 * blocked)
    }
    return samples
}
