import { CubeCamera, HalfFloatType, PerspectiveCamera, Scene, type Camera } from 'three'
import { CubeRenderTarget, type WebGPURenderer } from 'three/webgpu'
import type { FloorPlanState } from './constants'
import { shadowRevision } from './sun-shadow-cache'

export type ProbeFloor = Pick<FloorPlanState, 'rooms' | 'roomHeight'>
type ProbeRoom = FloorPlanState['rooms'][number]

/** One room, two bounded targets. Only complete cubes reach the main pass.
 * The capture scene excludes the display mirror, manipulators and old probe. */
export function roomProbe(renderer: WebGPURenderer, world: Scene, invalidate: () => void) {
    const capture = new Scene()
    const targets = [0, 1].map(() => new CubeRenderTarget(128, { type: HalfFloatType }))
    const rig = new CubeCamera(.08, 80, targets[0])
    rig.coordinateSystem = renderer.coordinateSystem
    rig.updateCoordinateSystem()
    let owner: ProbeRoom | undefined
    let revision: number | undefined
    let face = 0, writing = 0, complete = false
    return {
        update(scene: Scene, camera: Camera, {rooms, roomHeight}: ProbeFloor, moving: boolean) {
            const {x,y,z} = camera.position
            const room = rooms.find(r => x > r.x && x < r.x+r.width && z > r.z && z < r.z+r.depth && y > 0 && y < roomHeight)
            if (owner !== room) {
                owner = room
                complete = false
                face = 0
            }
            if (!room) return null
            const next = shadowRevision(world)
            if (revision !== next) {
                revision = next
                face = 0
            }
            if (!moving && face < 6) {
                rig.position.set(room.x + room.width/2, Math.min(1.5, roomHeight/2), room.z + room.depth/2)
                rig.updateMatrixWorld()
                capture.background = scene.background
                capture.children.length = 0
                for (const item of scene.children) {
                    if (item.type === 'Group' || 'isLight' in item) capture.children.push(item)
                }
                const previous = renderer.getRenderTarget()
                const target = targets[writing]
                try {
                    renderer.setRenderTarget(target, face)
                    renderer.render(capture, rig.children[face] as PerspectiveCamera)
                } finally {
                    renderer.setRenderTarget(previous)
                }
                face++
                if (face === 6) {
                    target.texture.needsPMREMUpdate = true
                    complete = true
                    writing = 1 - writing
                } else invalidate()
            }
            return complete ? targets[1-writing].texture : null
        },
        dispose() {
            capture.children.length = 0
            targets.forEach(target => target.dispose())
        },
    }
}
