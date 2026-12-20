import { BufferAttribute, Matrix4, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three'

// Approximate size of one complete image tile, in metres. Floor repeat settings
// are intentionally independent of the grain size on furniture.
const tileMetres: Record<string, number> = {
    leather: .42, fabric: .32, wicker: .55, wood: 1.2, metal: .5, 'marble-stone': 1.8,
}
export function furnitureRepeat(material?: { category: string; textureScale?: number },
    size = 1, assetRepeat?: number) {
    const repeat = assetRepeat ?? material?.textureScale ?? 1 / (tileMetres[material?.category ?? ''] ?? 1)
    return repeat / (Number.isFinite(size) && size > 0 ? size : 1)
}

// Keep authored seams and direction when the fitted mesh has uniform texel density.
// Reject collapsed triangles and stretched or inconsistently sized UV islands.
function authoredScale(source: BufferGeometry, fit: Matrix4) {
    const uv = source.getAttribute('uv'), p = source.getAttribute('position')
    if (!uv || uv.count !== p.count) return
    const index = source.index
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3()
    let area = 0, uvArea = 0, low = Infinity, high = 0
    for (let i = 0; i < (index?.count ?? p.count); i += 3) {
        const j = index?.getX(i) ?? i, k = index?.getX(i+1) ?? i+1, l = index?.getX(i+2) ?? i+2
        a.fromBufferAttribute(p,j).applyMatrix4(fit)
        b.fromBufferAttribute(p,k).applyMatrix4(fit).sub(a)
        c.fromBufferAttribute(p,l).applyMatrix4(fit).sub(a)
        const physical = normal.crossVectors(b,c).length()
        if (physical < 1e-10) continue
        const u = uv.getX(k)-uv.getX(j), v = uv.getY(k)-uv.getY(j)
        const s = uv.getX(l)-uv.getX(j), t = uv.getY(l)-uv.getY(j)
        const mapped = Math.abs(u*t-v*s)
        if (!(mapped > 0)) return
        const density = mapped / physical
        low = Math.min(low, density)
        high = Math.max(high, density)
        if (high > low * 1.6 || u*u+v*v > 1.5*density*b.lengthSq() ||
            s*s+t*t > 1.5*density*c.lengthSq()) return
        area += physical
        uvArea += mapped
    }
    if (uvArea > 0) return Math.sqrt(area / uvArea)
}

function mappedGeometry(source: BufferGeometry, fit: Matrix4, project: boolean, woodGrain: boolean) {
    const factor = !project && authoredScale(source, fit)
    if (factor) {
        const original = source.getAttribute('uv')
        const uv = new BufferAttribute(new Float32Array(original.count * 2), 2)
        for (let i = 0; i < original.count; i++)
            uv.setXY(i, original.getX(i) * factor, original.getY(i) * factor)
        return source.clone().setAttribute('uv', uv)
    }
    // Split corners so adjacent faces can use different planes without stretching edges.
    const geometry = source.index ? source.toNonIndexed() : source.clone()
    // Rotate the grain along the long edge of a projected board.
    let span: Vector3 | undefined
    if (woodGrain) {
        geometry.computeBoundingBox()
        span = geometry.boundingBox!.clone().applyMatrix4(fit).getSize(new Vector3())
    }
    const positions = geometry.getAttribute('position')
    const uv = new BufferAttribute(new Float32Array(positions.count * 2), 2)
    const corners = [new Vector3(), new Vector3(), new Vector3()]
    const normal = new Vector3(), edge = new Vector3()
    for (let i = 0; i < positions.count; i += 3) {
        for (let j = 0; j < 3; j++) corners[j].fromBufferAttribute(positions, i + j).applyMatrix4(fit)
        const [a, b, c] = corners
        normal.subVectors(b, a).cross(edge.subVectors(c, a))
        const x = Math.abs(normal.x), y = Math.abs(normal.y), z = Math.abs(normal.z)
        const side = x > y && x > z
        const top = !side && y > z
        const rotate = span && (top ? span.z : span.y) > (side ? span.z : span.x)
        for (let j = 0; j < 3; j++) {
            const p = corners[j]
            const u = side ? p.z : p.x, v = top ? p.z : -p.y
            uv.setXY(i + j, rotate ? v : u, rotate ? -u : v)
        }
    }
    geometry.deleteAttribute('tangent')
    return geometry.setAttribute('uv', uv)
}

/** Anchor finishes to fitted furniture coordinates, independent of placement or camera. */
export function mapFurnitureUV(model: Object3D, scale: [number, number, number], project = false) {
    const restore: (() => void)[] = []
    function visit(mesh: Object3D, parent: Matrix4) {
        if (mesh.matrixAutoUpdate) mesh.updateMatrix()
        const fit = mesh === model ? parent : parent.clone().multiply(mesh.matrix)
        for (const child of mesh.children) visit(child, fit)
        if (!(mesh instanceof Mesh) || Array.isArray(mesh.material) || !mesh.material.userData.metricFinish) return
        const original = mesh.geometry
        const projected = mappedGeometry(original, fit, project, mesh.material.userData.woodGrain)
        mesh.geometry = projected
        restore.push(() => {
            if (mesh.geometry === projected) mesh.geometry = original
            projected.dispose()
        })
    }
    visit(model, new Matrix4().makeScale(...scale))
    return () => restore.forEach(reset => reset())
}
