import { Mesh, Texture, type Object3D } from 'three'
import { staticFurnitureTemplate } from './static-furniture-template'

// Only the Blender furniture URL namespace is owned by this loader.
// Keep brief quality switches and 2D / 3D toggles warm.
const leases = new Map<string, { users: number; timer?: ReturnType<typeof setTimeout> }>()
const IDLE_MS = 30_000

export function retainFurnitureModel(url: string, scene: Object3D, clear: (url: string) => void) {
    const entry = leases.get(url) ?? { users: 0 }
    clearTimeout(entry.timer)
    entry.users++
    leases.set(url, entry)
    return () => {
        if (--entry.users) return
        entry.timer = setTimeout(() => {
            leases.delete(url)
            clear(url)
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
            resources.forEach(resource => resource.dispose())
        }, IDLE_MS)
    }
}
