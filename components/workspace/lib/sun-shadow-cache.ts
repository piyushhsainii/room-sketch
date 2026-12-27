import { DirectionalLight, type Scene } from 'three'

// Revisions live outside scene.userData so saves and exports cannot persist them.
const revisions = new WeakMap<Scene, number>()
let revisionId = 0

export function shadowRevision(world: Scene) { return revisions.get(world) }

export function dirtyShadowScene(world: Scene) {
    revisions.set(world, ++revisionId)
}

export function forgetShadowScene(world: Scene) {
    revisions.delete(world)
}

/** Each GPU device owns its light, depth texture and camera coordinate system.
 * Never give ShadowNode a WebGL light as it writes back into shadow.map. */
export class SunShadowCache {
    private readonly light = new DirectionalLight()
    private source?: DirectionalLight
    private revision?: number

    sync(world: Scene, source: DirectionalLight) {
        const light = this.light
        const revision = revisions.get(world)
        const shadow = light.shadow, original = source.shadow
        const changed = this.source !== source || revision === undefined || this.revision !== revision
            || !light.position.equals(source.position) || !light.target.position.equals(source.target.position)
            || !shadow.mapSize.equals(original.mapSize)
        this.source = source
        this.revision = revision
        light.visible = source.visible
        light.castShadow = true
        light.color.copy(source.color)
        light.intensity = source.intensity
        shadow.autoUpdate = false
        if (changed) {
            light.position.copy(source.position)
            light.target.position.copy(source.target.position)
            light.target.updateMatrixWorld()
            shadow.mapSize.copy(original.mapSize)
            shadow.bias = original.bias
            shadow.normalBias = original.normalBias
            shadow.radius = original.radius
            shadow.intensity = original.intensity
            const { left, right, top, bottom, near, far } = original.camera
            Object.assign(shadow.camera, { left, right, top, bottom, near, far })
            shadow.camera.updateProjectionMatrix()
            shadow.needsUpdate = true
        }
        return light
    }

    dispose() {
        this.light.dispose()
        this.source = undefined
    }
}
