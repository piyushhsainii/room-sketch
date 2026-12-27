import { createContext, useContext, useLayoutEffect, type RefObject } from 'react'
import { Frustum, Matrix4, Mesh, Object3D, Sphere, Vector3, type Camera } from 'three'

export const MirrorFaces = createContext<Set<Mesh> | null>(null)

/** Register only the silvered surface, leaving the original mesh intact for
 * picking, export, path tracing, and the environment-only fallback. */
export function useMirrorFaces(source: Object3D | RefObject<Object3D | null>, enabled: boolean, variant?: string) {
    const faces = useContext(MirrorFaces)
    useLayoutEffect(() => {
        if (!faces || !enabled) return
        const root = 'current' in source ? source.current : source
        const found: Mesh[] = []
        root?.traverse(node => {
            if (node instanceof Mesh && node.material.name === 'mirror') {
                faces.add(node)
                found.push(node)
            }
        })
        return () => { for (const node of found) faces.delete(node) }
    }, [source, enabled, variant, faces])
}

/** Reference and procedural mirrors use a local +Z box face or +Y disc cap.
 * Derive the normal from both transformed edges so nonuniform furniture fitting
 * doesn't tilt the reflection away from the actual glass. */
export function mirrorSelector() {
    const frustum = new Frustum(), clip = new Matrix4(), bounds = new Sphere()
    const size = new Vector3(), x = new Vector3(), y = new Vector3(), normal = new Vector3()
    const toEye = new Vector3(), eye = new Vector3()
    let previous: Mesh | undefined
    return (faces: Set<Mesh>, camera: Camera, result: Matrix4) => {
        camera.updateWorldMatrix(true, false)
        eye.setFromMatrixPosition(camera.matrixWorld)
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        let best = .001, selected: Mesh | undefined
        for (const face of faces) {
            if (Array.isArray(face.material) || face.material.transparent || !camera.layers.test(face.layers)) continue
            let parent: Object3D | null = face
            while (parent?.visible) parent = parent.parent
            if (parent) continue
            face.updateWorldMatrix(true, false)
            const geometry = face.geometry
            if (!geometry.boundingBox) geometry.computeBoundingBox()
            geometry.boundingBox!.getSize(size)
            geometry.boundingBox!.getCenter(bounds.center)
            const disc = size.y < size.z
            if (disc) bounds.center.y += size.y / 2
            else bounds.center.z += size.z / 2
            bounds.center.applyMatrix4(face.matrixWorld)
            x.setFromMatrixColumn(face.matrixWorld, 0).multiplyScalar(size.x)
            y.setFromMatrixColumn(face.matrixWorld, disc ? 2 : 1).multiplyScalar(disc ? -size.z : size.y)
            bounds.radius = Math.hypot(x.length(), y.length()) / 2
            if (!frustum.intersectsSphere(bounds)) continue
            toEye.subVectors(eye, bounds.center)
            const distance = toEye.length()
            if (distance < .02 || distance > 12) continue
            const area = normal.crossVectors(x, y).length()
            const facing = normal.normalize().dot(toEye) / distance
            const score = area * facing / (distance * distance) * (previous === face ? 1.15 : 1)
            if (score <= best) continue
            selected = face
            best = score
            result.makeBasis(x, y, normal).setPosition(bounds.center.addScaledVector(normal, .0006))
        }
        previous = selected
        return selected
    }
}
