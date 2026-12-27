import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Scene, type BufferGeometry, type Object3D } from 'three'
import { shadowRevision } from './sun-shadow-cache'

type Wall = Mesh<BoxGeometry, MeshStandardMaterial[]>

// Restrict sharing to opaque standard finishes. Textures, glass and
// inspection materials keep their original draw path.
function paint(m: MeshStandardMaterial) {
    if (m.type !== 'MeshStandardMaterial' || m.transparent || !m.visible || m.opacity !== 1 ||
        !m.depthWrite || !m.depthTest || m.clippingPlanes || m.vertexColors || m.wireframe || m.alphaTest ||
        !m.colorWrite || m.stencilWrite || m.alphaHash ||
        m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.bumpMap || m.alphaMap ||
        m.aoMap || m.lightMap || m.emissiveMap || m.envMap || m.displacementMap) return ''
    return [m.color.r,m.color.g,m.color.b,m.roughness,m.metalness,m.side,m.polygonOffset,
        m.polygonOffsetFactor,m.polygonOffsetUnits,m.emissive.r,m.emissive.g,m.emissive.b,
        m.emissiveIntensity,m.flatShading,m.toneMapped,m.depthFunc,m.fog].join(',')
}

// Check the actual vertex streams. Primitive parameters alone cannot
// distinguish an authored box from a translated or deformed one.
function sameShape(a: BufferGeometry, b: BufferGeometry) {
    if (a === b) return true
    if (a.type !== b.type || !!a.index !== !!b.index ||
        Object.keys(a.attributes).length !== Object.keys(b.attributes).length) return false
    for (const key of ['index', ...Object.keys(a.attributes)]) {
        const x = key === 'index' ? a.index : a.attributes[key]
        const y = key === 'index' ? b.index : b.attributes[key]
        if (!x && !y) continue
        if (!x || !y || 'isInterleavedBufferAttribute' in x || 'isInterleavedBufferAttribute' in y ||
            x.itemSize !== y.itemSize || x.normalized !== y.normalized ||
            x.array.constructor !== y.array.constructor || x.array.length !== y.array.length) return false
        for (let i=0; i<x.array.length; i++) if (x.array[i] !== y.array[i]) return false
    }
    return true
}

export function overviewWalls(scene: Scene, root: Object3D = scene) {
    const box = new BoxGeometry()
    const scale = new Matrix4()
    let revision: number | undefined
    const skip = new MeshStandardMaterial({visible:false})
    const frames: { mesh: InstancedMesh; sources: Mesh[] }[] = []
    const batches: { mesh: InstancedMesh; walls: Wall[]; remaining: MeshStandardMaterial[][]; complete: boolean }[] = []
    const originals: MeshStandardMaterial[][] = []
    const swapped: Wall[] = []
    const hidden: Mesh[] = []
    // Sibling walls share a long chain of floor and room groups. Update
    // each ancestor once per draw, while still following animated sashes.
    const updated = new Set<Object3D>()
    function refresh(node: Object3D): boolean {
        if (!node.visible) return false
        if (updated.has(node)) return true
        if (node !== scene && (!node.parent || !refresh(node.parent))) return false
        node.updateWorldMatrix(false, false)
        updated.add(node)
        return true
    }
    function writeInstance(mesh: InstancedMesh, index: number, matrix: Matrix4) {
        // A camera-only frame typically changes no model matrices. Avoid
        // re-uploading the whole instance buffer for those frames.
        const array = mesh.instanceMatrix.array
        for (let i=0; i<16; i++) {
            if (array[index*16+i] !== Math.fround(matrix.elements[i])) {
                mesh.setMatrixAt(index,matrix)
                return true
            }
        }
        return false
    }
    function clear() {
        for (const {mesh} of frames) mesh.dispose()
        frames.length = 0
        for (const {mesh} of batches) mesh.dispose()
        batches.length = 0
    }
    function rebuild() {
        clear()
        const groups = new Map<string, Wall[]>()
        const profiles = new Map<string, Mesh[]>()
        root.traverseVisible(wall => {
            if (wall instanceof Mesh && wall.type === 'Mesh' && !(wall instanceof InstancedMesh) &&
                !wall.morphTargetInfluences && !wall.children.length && !wall.renderOrder && wall.layers.mask === 1 &&
                wall.geometry.drawRange.start === 0 && wall.geometry.drawRange.count === Infinity &&
                !wall.customDepthMaterial && !wall.customDistanceMaterial &&
                wall.material instanceof MeshStandardMaterial && wall.material.name !== 'mirror') {
                const g = wall.geometry
                const shape = g.userData.windowProfile || (['BoxGeometry','CylinderGeometry','SphereGeometry','PlaneGeometry'].includes(g.type) && g.attributes.position.count < 500
                    ? g.type + JSON.stringify(g.parameters) : g.uuid)
                const finish = shape && paint(wall.material)
                if (finish) {
                    const key = [shape, finish, wall.castShadow, wall.receiveShadow].join('|')
                    const group = profiles.get(key)
                    if (group) {
                        if (sameShape(group[0].geometry,g)) group.push(wall)
                    }
                    else profiles.set(key, [wall])
                }
            }
            if (!wall.userData.walkBlocker || !(wall instanceof Mesh) || !(wall.geometry instanceof BoxGeometry)
                || !Array.isArray(wall.material) || wall.material.length !== 6 || wall.renderOrder || wall.layers.mask !== 1) return
            const p = wall.geometry.parameters
            if (p.widthSegments !== 1 || p.heightSegments !== 1 || p.depthSegments !== 1 ||
                Math.min(p.width,p.height,p.depth) <= 0) return
            const faces = wall.material.map(m => m && paint(m))
            if (!faces.some(Boolean) || wall.material.some(m => !m || m.transparent)) return
            const key = [wall.castShadow, wall.receiveShadow, ...faces].join('|')
            const group = groups.get(key)
            if (group) group.push(wall)
            else groups.set(key,[wall])
        })
        for (const sources of profiles.values()) {
            if (sources.length < 2) continue
            const first = sources[0]
            const mesh = new InstancedMesh(first.geometry, first.material, sources.length)
            mesh.userData.overviewBatch = true
            mesh.castShadow = first.castShadow
            mesh.receiveShadow = first.receiveShadow
            mesh.frustumCulled = false
            frames.push({mesh,sources})
        }
        for (const walls of groups.values()) {
            if (walls.length < 2) continue
            const mesh = new InstancedMesh(box, walls[0].material.map(m => paint(m) ? m : skip), walls.length)
            mesh.userData.overviewBatch = true
            mesh.castShadow = walls[0].castShadow
            mesh.receiveShadow = walls[0].receiveShadow
            mesh.frustumCulled = false
            const remaining = walls.map(w => w.material.map(m => paint(m) ? skip : m))
            batches.push({mesh,walls,remaining,complete: remaining[0].every(m => m === skip)})
        }
    }
    return {
        draw(render: () => void) {
            const next = shadowRevision(scene)
            if (next === undefined) return render()
            if (revision !== next) {
                rebuild()
                revision = next
            }
            // Only borrow the scene for the synchronous draw. Picking, exports,
            // and editing always see the source meshes outside this call.
            try {
                for (const {mesh,sources} of frames) {
                    let count = 0
                    let changed = false
                    for (const source of sources) {
                        if (!refresh(source)) continue
                        if (source.matrixWorld.determinant() <= 0) continue
                        if (writeInstance(mesh,count++, source.matrixWorld)) changed = true
                        hidden.push(source)
                        source.visible = false
                    }
                    mesh.count = count
                    if (changed) mesh.instanceMatrix.needsUpdate = true
                    if (count) scene.add(mesh)
                }
                for (const {mesh,walls,remaining,complete} of batches) {
                    let count = 0
                    let changed = false
                    for (let i=0; i<walls.length; i++) {
                        const wall = walls[i]
                        if (!refresh(wall)) continue
                        const {width,height,depth} = wall.geometry.parameters
                        if (writeInstance(mesh,count++, scale.makeScale(width,height,depth).premultiply(wall.matrixWorld))) changed = true
                        // Avoid traversing six invisible groups per fully batched leaf.
                        if (complete && !wall.children.length) {
                            hidden.push(wall)
                            wall.visible = false
                            continue
                        }
                        swapped.push(wall)
                        originals.push(wall.material)
                        wall.material = remaining[i]
                    }
                    mesh.count = count
                    if (changed) mesh.instanceMatrix.needsUpdate = true
                    if (count) scene.add(mesh)
                }
                render()
            } finally {
                updated.clear()
                for (const source of hidden) source.visible = true
                for (const {mesh} of frames) scene.remove(mesh)
                for (const {mesh} of batches) scene.remove(mesh)
                for (let i=0;i<swapped.length;i++) swapped[i].material = originals[i]
                hidden.length = swapped.length = originals.length = 0
            }
        },
        dispose() { clear(); box.dispose(); skip.dispose() },
    }
}
