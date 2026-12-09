import { useLayoutEffect, useMemo, useRef } from 'react'
import { DataTexture, Euler, InstancedMesh, LinearFilter, Object3D, RGBAFormat } from 'three'
import type { FloorPlanState } from '../lib/constants'
import { getFurnitureFootprintFor } from '../lib/furniture-constants'
import { isRug } from '../lib/gaming-catalog'

// A soft decal grounds furniture without adding a shadow-casting light or a render pass.
function makeTexture() {
    const size = 32
    const rgba = new Uint8Array(size * size * 4).fill(255)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const radius = Math.hypot((2 * x + 1) / size - 1, (2 * y + 1) / size - 1)
        rgba[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, 1 - radius * radius) ** 2.5)
    }
    const texture = new DataTexture(rgba, size, size, RGBAFormat)
    texture.magFilter = texture.minFilter = LinearFilter
    texture.needsUpdate = true
    return texture
}

export function FurnitureContactShadows({ fp }: { fp: FloorPlanState }) {
    const batch = useRef<InstancedMesh>(null)
    const texture = useMemo(makeTexture, [])
    useLayoutEffect(() => () => texture.dispose(), [texture])
    const marks = useMemo(() => {
        const items = []
        for (const f of fp.furniture) {
            if ((f.heightOffset ?? 0) > .025 || f.indoorAnchor || isRug(f.type)) continue
            const room = fp.rooms.find(room => f.x > room.x + .2 && f.x < room.x + room.width - .2 &&
                f.z > room.z + .2 && f.z < room.z + room.depth - .2)
            if (!room) continue
            const { w, d } = getFurnitureFootprintFor(f)
            const c = Math.abs(Math.cos(f.rotation)), s = Math.abs(Math.sin(f.rotation))
            const halfWidth = (c * w + s * d) / 2
            const halfDepth = (s * w + c * d) / 2
            const scale = Math.min(1.2,
                (Math.min(f.x - room.x, room.x + room.width - f.x) - .1) / halfWidth,
                (Math.min(f.z - room.z, room.z + room.depth - f.z) - .1) / halfDepth)
            if (scale > .4) items.push({ x: f.x, z: f.z, rotation: f.rotation, w: w * scale, d: d * scale })
        }
        return items
    }, [fp])
    useLayoutEffect(() => {
        if (!batch.current) return
        const transform = new Object3D()
        const rotation = new Euler(-Math.PI / 2, 0, 0, 'YXZ')
        marks.forEach((mark, i) => {
            transform.position.set(mark.x, .008, mark.z)
            rotation.y = -mark.rotation
            transform.rotation.copy(rotation)
            transform.scale.set(mark.w, mark.d, 1)
            transform.updateMatrix()
            batch.current?.setMatrixAt(i, transform.matrix)
        })
        batch.current.instanceMatrix.needsUpdate = true
        batch.current.computeBoundingSphere()
    }, [marks])
    if (!marks.length) return null
    return <instancedMesh key={marks.length} ref={batch} args={[undefined, undefined, marks.length]}
        userData={{ workspaceTransformGuide: true }} raycast={() => undefined}>
        <planeGeometry />
        <meshBasicMaterial map={texture} color="#302722" opacity={.24} transparent depthWrite={false} />
    </instancedMesh>
}
