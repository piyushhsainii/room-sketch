import { Raycaster, Vector3, type Intersection, type Object3D } from 'three'

const PLAYER_RADIUS = .19
const SHOULDER_OFFSETS = [0, -PLAYER_RADIUS, PLAYER_RADIUS]

export function createWalkCollision() {
    const ray = new Raycaster()
    const origin = new Vector3()
    const direction = new Vector3()
    const hits: Intersection[] = []

    return (position: Vector3, foot: number, dx: number, dz: number, walls: Object3D[]) => {
        const sweep = (x: number, z: number) => {
            const distance = Math.hypot(x, z)
            if (distance < 1e-5) return 0
            direction.set(x / distance, 0, z / distance)
            let safe = distance
            for (const offset of SHOULDER_OFFSETS) {
                origin.set(position.x + direction.z * offset, foot + .7, position.z - direction.x * offset)
                ray.set(origin, direction)
                ray.far = safe + PLAYER_RADIUS
                hits.length = 0
                ray.intersectObjects(walls, false, hits)
                if (hits.length) safe = Math.max(0, Math.min(safe, hits[0].distance - PLAYER_RADIUS))
                if (safe === 0) break
            }
            position.addScaledVector(direction, safe)
            return safe / distance
        }
        const progress = sweep(dx, dz)
        if (progress >= 1) return
        // An axis component can still move along the obstruction.
        const remaining = 1 - progress
        sweep(dx * remaining, 0)
        sweep(0, dz * remaining)
    }
}
