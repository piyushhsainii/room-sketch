import type { Material } from 'three'

/** Transparent changes alter shader defines; updating opacity alone leaves an opaque shader cached. */
export function refreshMaterialTransparency(material: Material) {
    const key = `${material.transparent}:${material.depthWrite}`
    if (material.userData.transparencyProgram !== key) {
        material.userData.transparencyProgram = key
        material.needsUpdate = true
    }
}
