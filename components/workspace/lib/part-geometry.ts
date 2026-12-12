import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { GlbPart } from './custom-furniture'

// Unit meshes shared by every instance and the offline catalog renderer.
const shapes = new Map<string, BufferGeometry>()
export function partGeometry(id: string, part: GlbPart) {
    const soft = id === 'gaming_headphones' || id === 'gaming_chair' || id === 'cafe_banquette'
    const key = part.padded ? 'padded' : part.shape === 'cylinder' ?
        String(part.sides ?? 24) : id === 'custom_model' || part.alpha < 1 ? 'box' : soft ? 'soft' : 'edge'
    let geometry = shapes.get(key)
    if (!geometry) {
        geometry = key === 'padded' ? new SphereGeometry(.5, 24, 16) :
            key === 'box' ? new BoxGeometry() : key === 'soft' ? new RoundedBoxGeometry(1,1,1,2,.135) :
            key === 'edge' ? new RoundedBoxGeometry(1,1,1,1,.024) : new CylinderGeometry(.5,.5,1,Number(key))
        shapes.set(key, geometry)
    }
    return geometry
}
