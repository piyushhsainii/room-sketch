import type { Texture } from 'three'
import { furnitureTextureView } from './furniture-surface'

// The loader owns the source image. Only identical sampler settings share a view.
const sources = new WeakMap<Texture, Map<string, Texture>>()
const references = new WeakMap<Texture, number>()

export function sharedFurnitureTexture(source: Texture, role: string, x: number, y: number, flip: boolean) {
    let views = sources.get(source)
    if (!views) sources.set(source, views = new Map())
    const key = JSON.stringify([role, x, y, flip])
    let view = views.get(key)
    if (!view) {
        view = furnitureTextureView(source, role, x, y, flip)
        views.set(key, view)
        // Resizable rugs can produce an unbounded sequence of sampler sizes.
        view.addEventListener('dispose', () => {
            if (views.get(key) === view) views.delete(key)
        })
    }
    return view
}

// Count committed consumers only. A disposed view can be uploaded again on reuse.
export function retainFurnitureTextures(views: Texture[]) {
    for (const view of views) {
        if (!references.has(view)) view.needsUpdate = true
        references.set(view, (references.get(view) ?? 0) + 1)
    }
    return () => {
        for (const view of views) {
            const count = references.get(view)!
            if (count > 1) references.set(view, count - 1)
            else {
                references.delete(view)
                view.dispose()
            }
        }
    }
}
