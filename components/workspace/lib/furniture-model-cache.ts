import { BufferGeometry, Mesh, Texture, type Object3D } from 'three'
import { staticFurnitureTemplate } from './static-furniture-template'

type Lease = { users: number; timer?: ReturnType<typeof setTimeout> }
const leases = new Map<string, Lease>()
const idle = new Map<string, { bytes: number; release: () => void }>()
const IDLE_MS = 30_000

// Bound only unused models. A loaded object must keep its buffers while any
// viewport, including a second editor or the tracer, still references it.
function collectResources(scene: Object3D) {
    const resources = new Set<{ dispose(): void }>()
    const collect = (node: Object3D) => {
        if (!(node instanceof Mesh)) return
        resources.add(node.geometry)
        for (const material of [node.material].flat()) {
            resources.add(material)
            for (const value of Object.values(material)) {
                if (value instanceof Texture) resources.add(value)
            }
        }
    }
    scene.traverse(collect)
    staticFurnitureTemplate(scene).traverse(collect)
    let bytes = 0
    for (const resource of resources) {
        if (resource instanceof BufferGeometry) {
            for (const key of Object.keys(resource.attributes)) bytes += resource.getAttribute(key).array.byteLength
            bytes += resource.index?.array.byteLength ?? 0
        } else if (resource instanceof Texture) {
            const image = resource.image as {width?: number; height?: number} | undefined
            bytes += (image?.width ?? 0) * (image?.height ?? 0) * 4 * (resource.generateMipmaps ? 4/3 : 1)
        }
    }
    return { resources, bytes }
}

export function retainFurnitureModel(url: string, scene: Object3D, clear: (url: string) => void) {
    const entry: Lease = leases.get(url) ?? { users: 0 }
    clearTimeout(entry.timer)
    idle.delete(url)
    entry.users++
    leases.set(url, entry)
    let retained = true
    return () => {
        if (!retained) return
        retained = false
        if (--entry.users) return
        // Defer collection past Strict Mode remounts and synchronous LOD swaps.
        entry.timer = setTimeout(() => {
            const {resources, bytes} = collectResources(scene)
            function release() {
                if (entry.users || !idle.delete(url)) return
                clearTimeout(entry.timer)
                leases.delete(url)
                clear(url)
                resources.forEach(resource => resource.dispose())
            }
            idle.set(url, { bytes, release })
            entry.timer = setTimeout(release, IDLE_MS)
            const small = typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4
            const limit = (small ? 8 : 24) * 1024 * 1024
            let total = 0
            for (const item of idle.values()) total += item.bytes
            for (const item of idle.values()) {
                if (total <= limit) break
                item.release()
                total -= item.bytes
            }
        }, 0)
    }
}
