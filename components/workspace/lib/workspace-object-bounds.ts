import { Box3, Matrix4, Mesh, Object3D } from 'three'

export function workspaceObjectBounds(root: Object3D, frame?: Object3D, exclude?: Object3D) {
    const bounds = new Box3()
    const partBounds = new Box3()
    const matrix = new Matrix4()
    root.updateWorldMatrix(true, true)
    const worldToLocal = frame?.matrixWorld.clone().invert()

    function add(object: Object3D) {
        if (object === exclude || !object.visible || object.userData.workspaceIgnorePicking) return
        if (object instanceof Mesh) {
            const geometry = object.geometry
            if (geometry.boundingBox === null) geometry.computeBoundingBox()
            matrix.copy(object.matrixWorld)
            if (worldToLocal) matrix.premultiply(worldToLocal)
            bounds.union(partBounds.copy(geometry.boundingBox).applyMatrix4(matrix))
        }
        object.children.forEach(add)
    }

    add(root)
    return bounds
}
