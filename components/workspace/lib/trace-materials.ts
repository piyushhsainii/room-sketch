import { BufferAttribute, BufferGeometry, Mesh } from 'three'

// The tracer merges one group per mesh but flattens material arrays. Split
// grouped walls before that merge so later furniture keeps its own indices.
// The temporary geometry shares read-only vertex attributes with its source.
export function traceParts(mesh: Mesh): Mesh[] {
    if (!Array.isArray(mesh.material)) return mesh.material.visible ? [mesh] : []
    const source = mesh.geometry
    const parts: Mesh[] = []
    const total = source.index?.count ?? source.attributes.position.count
    const range = source.drawRange
    for (const group of source.groups) {
        const material = mesh.material[group.materialIndex ?? 0]
        if (!material?.visible) continue
        const start = Math.max(range.start, group.start)
        const end = Math.min(total, range.start + range.count, group.start + group.count)
        if (end <= start) continue
        const geometry = new BufferGeometry()
        for (const [key, attr] of Object.entries(source.attributes)) geometry.setAttribute(key, attr)
        const indices = source.index ? source.index.array.slice(start,end)
            : Uint32Array.from({length:end-start}, (_,i)=>start+i)
        geometry.setIndex(new BufferAttribute(indices,1))
        const part = new Mesh(geometry,material)
        part.matrixWorld.copy(mesh.matrixWorld)
        parts.push(part)
    }
    return parts
}
