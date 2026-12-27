import { InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, type Group, type Object3D } from 'three'
import type { PlacedFurniture } from './furniture-constants'
import { furnitureYaw } from './furniture-transform'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'

/** Group matching nearby items so their render and LOD decisions stay local. */
export function furnitureBatches(items: PlacedFurniture[], enabled: boolean) {
    if (!enabled) return { singles: items, batches: [] }
    const singles: PlacedFurniture[] = []
    const groups = new Map<string, PlacedFurniture[]>()
    for (const item of items) {
        if (!FURNITURE_MODELS[item.type]?.hasLevels || item.forceProcedural || item.variant || item.workstation ||
            item.materialId || item.materialTint || item.counterProfile || item.finishPalette || item.partMaterials ||
            !Number.isFinite(item.scale) || item.scale <= 0) {
            singles.push(item)
            continue
        }
        const key = JSON.stringify([item.type, item.scale, item.targetWidth, item.targetDepth,
            item.targetHeight, item.heightScale, Math.floor(item.x / 6), Math.floor(item.z / 6),
            Math.floor((item.heightOffset ?? 0) / 3)])
        const group = groups.get(key)
        if (group) group.push(item)
        else groups.set(key, [item])
    }
    const batches: [string, PlacedFurniture[]][] = []
    for (const [key, items] of groups) {
        if (items.length < 2) singles.push(...items)
        else batches.push([key, items])
    }
    return { singles, batches }
}

function placement(item: PlacedFurniture, offset: number) {
    return new Matrix4().makeRotationY(furnitureYaw(item.rotation) + (item.rotationOffset ?? 0) + offset)
        .setPosition(item.x, item.heightOffset ?? 0, item.z)
}

/** Preserve the representative's fitted model and effective materials. */
export function mountFurnitureBatch(group: Group, source: Object3D, items: PlacedFurniture[], rotationOffset: number) {
    group.updateWorldMatrix(true, true)
    const meshes: Mesh[] = []
    source.traverseVisible(node => { if (node instanceof Mesh) meshes.push(node) })
    if (!meshes.length || meshes.some(mesh => mesh instanceof InstancedMesh ||
        [mesh.material].flat().some(mat => mat.transparent ||
            (mat instanceof MeshPhysicalMaterial && mat.transmission > 0)))) return

    const parentInverse = group.matrixWorld.clone().invert()
    const firstInverse = placement(items[0], rotationOffset).invert()
    const placements = items.map(item => placement(item, rotationOffset).multiply(firstInverse))
    const groupLocal = group.matrix.clone()
    const groupLocalInverse = groupLocal.clone().invert()
    const instanced = meshes.map(mesh => {
        const batch = new InstancedMesh(mesh.geometry, mesh.material, items.length)
        const meshMatrix = parentInverse.clone().multiply(mesh.matrixWorld)
        placements.forEach((placement, index) => batch.setMatrixAt(index,
            groupLocalInverse.clone().multiply(placement).multiply(groupLocal).multiply(meshMatrix)))
        batch.castShadow = mesh.castShadow
        batch.receiveShadow = mesh.receiveShadow
        batch.computeBoundingBox()
        batch.computeBoundingSphere()
        group.add(batch)
        return batch
    })
    source.visible = false
    return () => {
        source.visible = true
        for (const batch of instanced) {
            group.remove(batch)
            batch.dispose()
        }
    }
}
