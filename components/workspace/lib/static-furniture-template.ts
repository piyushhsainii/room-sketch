import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const templates = new WeakMap<THREE.Object3D, THREE.Object3D>()

/** Combine static, opaque leaf meshes with identical materials/attributes.
 * Bake nested transforms once per cached GLTF asset. Preserve glass, skinning,
 * morph targets and unusual geometry; instances still own their finish materials. */
export function staticFurnitureTemplate(source: THREE.Object3D): THREE.Object3D {
    const cached = templates.get(source)
    if (cached) return cached
    source.updateMatrixWorld(true)
    const template = source.clone(true)
    const originals: THREE.Object3D[] = [], copies: THREE.Object3D[] = []
    source.traverse(node => originals.push(node)); template.traverse(node => copies.push(node))
    const inverse = source.matrixWorld.clone().invert()
    const buckets = new Map<string, { mesh: THREE.Mesh; copy: THREE.Object3D; matrix: THREE.Matrix4 }[]>()
    originals.forEach((node, i) => {
        if (!(node instanceof THREE.Mesh) || node.children.length || Array.isArray(node.material) ||
            node.material.transparent || (node.material as THREE.MeshPhysicalMaterial).transmission > 0 || node.renderOrder !== 0 || (node as THREE.SkinnedMesh).isSkinnedMesh ||
            (node as THREE.InstancedMesh).isInstancedMesh || node.morphTargetInfluences ||
            Object.keys(node.geometry.morphAttributes).length || Number.isFinite(node.geometry.drawRange.count)) return
        for (let parent: THREE.Object3D | null = node; parent; parent = parent.parent) if (!parent.visible) return
        const matrix = inverse.clone().multiply(node.matrixWorld)
        if (matrix.determinant() <= 0) return
        const attributes = Object.entries((node.geometry as THREE.BufferGeometry).attributes).map(([name, a]) =>
            [name, a.itemSize, a.normalized, a.array.constructor.name]).sort()
        const key = JSON.stringify([node.material.uuid, !!node.geometry.index, attributes])
        const bucket = buckets.get(key) ?? []
        bucket.push({ mesh: node, copy: copies[i], matrix }); buckets.set(key, bucket)
    })
    for (const bucket of buckets.values()) {
        if (bucket.length < 2) continue
        const parts = bucket.map(({ mesh, matrix }) => mesh.geometry.clone().applyMatrix4(matrix))
        const geometry = mergeGeometries(parts, false)
        parts.forEach(part => part.dispose())
        if (!geometry) continue
        const merged = new THREE.Mesh(geometry, bucket[0].mesh.material)
        merged.name = bucket[0].mesh.name
        merged.castShadow = bucket.some(item => item.mesh.castShadow)
        merged.receiveShadow = bucket.some(item => item.mesh.receiveShadow)
        bucket.forEach(item => item.copy.removeFromParent())
        template.add(merged)
    }
    templates.set(source, template)
    return template
}
