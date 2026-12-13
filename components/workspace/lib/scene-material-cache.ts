import { MeshStandardMaterial, Texture, type Material } from 'three'

type Entry = { material: Material; references: number; remove: () => void }
const owners = new WeakMap<object, Map<string, Entry>>()
const entries = new WeakMap<Material, Entry>()
const finishes = new WeakMap<Material, string>()

// GLTFLoader creates separate immutable sources for every file. Match plain
// PBR finishes across files, retaining semantic names, lighting and alpha.
// Embedded textures, physical extensions and custom shaders stay source-local.
function finishKey(source: Material) {
    const cached = finishes.get(source)
    if (cached) return cached
    let key = source.uuid
    if (source instanceof MeshStandardMaterial && source.type === "MeshStandardMaterial" &&
        !Object.values(source).some(value => value instanceof Texture)) {
        const { uuid: _id, ...properties } = source.toJSON()
        key = JSON.stringify(properties)
    }
    finishes.set(source, key)
    return key
}

export function acquireSceneMaterial(owner: object, source: Material, signature: string, create: () => Material): Material {
    let pool = owners.get(owner)
    if (!pool) owners.set(owner, pool = new Map())
    const key = finishKey(source) + ':' + signature
    const existing = pool.get(key)
    if (existing) {
        existing.references++
        return existing.material
    }
    const material = create()
    const entry = { material, references: 1, remove: () => pool.delete(key) }
    pool.set(key, entry)
    entries.set(material, entry)
    return material
}

export function releaseSceneMaterial(material: Material) {
    const entry = entries.get(material)
    if (entry && --entry.references === 0) {
        entry.remove()
        entries.delete(material)
        material.dispose()
    }
}
