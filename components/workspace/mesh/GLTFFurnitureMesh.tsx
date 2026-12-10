'use client'
import {acquireSceneMaterial,releaseSceneMaterial} from '../lib/scene-material-cache'
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'

import type { PlacedFurniture } from '../lib/furniture-constants'
import type { FurnitureModelDef } from './furniture-model-registry'

import { getMaterialsFor } from '../texture/universalMaterials'
import { MATERIAL_REGISTRY } from '../lib/constants'
import { useTextureMaterialProps } from './furnitureMesh'
import { useClickVsDrag } from '@/lib/helpers'
import { FURNITURE_SIZE_MULTIPLIER as GLB_DEFAULT_SIZE_MULTIPLIER } from '../lib/custom-furniture'
import { removeSurfaceMaps, SceneTextures } from '../texture/scene-textures'
import { staticFurnitureTemplate } from '../lib/static-furniture-template'
import { furnitureYaw } from '../lib/furniture-transform'
import { resolvedFurnitureHeight } from '../lib/furniture-dimensions'
import { SceneRenderOptimizations } from '../lib/render-policy'
import { CheapPreviewGlass } from '../PreviewGlassMaterial'
import { previewGlassParameters } from '../lib/preview-glass'
import { applyFurnitureGlazing, applyFurnitureSurface, furnitureSurface, furnitureOverrideAllowed, furnitureMaterialUrls, furnitureMaterialColor } from '../lib/furniture-surface'

const _furnitureMatById = new Map(
    getMaterialsFor('furniture').map(m => [m.id, m])
)

export function GLTFFurnitureMesh({
    f,
    def,
    selected = false,
    interactive = false,
    overlapping = false,
    onSelect,
    opacity = 1,
    transparent = false,
}: {
    f: PlacedFurniture
    def: FurnitureModelDef
    selected?: boolean
    interactive?: boolean
    overlapping?: boolean
    onSelect?: (id: string) => void
    opacity?: number
    transparent?: boolean
}) {
    const itemTransparent = transparent || opacity < 1
    const showTextures = useContext(SceneTextures)
    const optimize = useContext(SceneRenderOptimizations)
    const cheapGlass = useContext(CheapPreviewGlass)

    const groupRef = useRef<THREE.Group>(null)

    const [hovered, setHovered] = useState(false)

    const gl = useThree(state=>state.gl)

    // -------------------------------------------------------------------------
    // LOAD GLB
    // -------------------------------------------------------------------------

    const { scene } = useGLTF(def.url)

    /*
     * Clone the GLB so that changing materials/textures on this furniture
     * instance does not modify the original cached GLTF scene.
     */
    const cloned = useMemo(() => {
        return (optimize ? staticFurnitureTemplate(scene) : scene).clone(true)
    }, [scene, optimize])

    // -------------------------------------------------------------------------
    // MEASURE MODEL
    // -------------------------------------------------------------------------

    const measuredSize = useMemo(() => {
        const box = new THREE.Box3().setFromObject(cloned)
        const size = new THREE.Vector3()
        box.getSize(size)

        return [
            size.x,
            size.y,
            size.z,
        ] as [number, number, number]
    }, [cloned])

    useEffect(() => {
        if (process.env.NEXT_PUBLIC_DEBUG_GLTF !== '1') return
        console.log('[REAL SIZE]', def.url, {
            x: measuredSize[0],
            y: measuredSize[1],
            z: measuredSize[2],
        })
    }, [measuredSize, def.url])

    // -------------------------------------------------------------------------
    // SCALE
    // -------------------------------------------------------------------------

    // furniture-constants.ts



    const scale = useMemo(() => {
        const baseWidth =
            f.targetWidth ??
            def.defaultTargetWidth ??
            measuredSize[0] * 3

        const baseDepth =
            f.targetDepth ??
            def.defaultTargetDepth ??
            measuredSize[2] * 3

        const userScale = f.scale ?? 1

        const w = (f.targetWidth ?? def.defaultTargetWidth ?? measuredSize[0] * 3) * userScale
        const d = baseDepth * userScale


        const sx = (w / measuredSize[0]) * GLB_DEFAULT_SIZE_MULTIPLIER   // 1.3

        const sz =
            (d / measuredSize[2]) *
            GLB_DEFAULT_SIZE_MULTIPLIER

        // Match reference meshes and host anchors, including registered heights.
        // This branch is GLTF even for types that also have a reference template.
        const sy = resolvedFurnitureHeight(f, measuredSize[1], def) / measuredSize[1]

        return [sx, sy, sz] as [number, number, number]
    }, [
        f.targetWidth,
        f.targetDepth,
        f.heightScale,
        f.targetHeight,
        f.scale,
        def,
        measuredSize,
    ])

    // -------------------------------------------------------------------------
    // SELECTED MATERIAL
    // -------------------------------------------------------------------------

    const overrideMat = f.materialId
        ? _furnitureMatById.get(f.materialId)
        : undefined

    /*
     * Build the texture URL collection from the selected universal material.
     *
     * At the moment the universal material primarily supplies:
     *
     *   textureUrl
     *   normalMapUrl
     *   roughnessMapUrl
     *
     * Only add a URL when it actually exists.
     */
    const textureUrls = useMemo(() => furnitureMaterialUrls(overrideMat, f.materialTint), [overrideMat, f.materialTint])

    // -------------------------------------------------------------------------
    // TEXTURE SCALE
    // -------------------------------------------------------------------------

    /*
     * The old value was:
     *
     *     useTextureMaterialProps(textureUrls, 2, 2)
     *
     * which caused the fabric pattern to become extremely dense on many GLBs.
     *
     * Use a much larger physical-looking texture size by default.
     *
     * If UniversalMaterial later gets:
     *
     *     textureScale?: number
     *
     * this automatically uses that value.
     */
    const textureScale =
        overrideMat?.textureScale ?? def.textureRepeatOverride ?? 0.35

    const {
        textures,
        status,
    } = useTextureMaterialProps(
        textureUrls,
        textureScale,
        textureScale,
        false,
    )
    // Authored models contain flat colors. Supply actual surface maps even when
    // no explicit finish was selected, retaining each slot's color/palette.
    const { textures: woodTextures } = useTextureMaterialProps(furnitureMaterialUrls(MATERIAL_REGISTRY.wood, '#FFFFFF'), .1, .1, false)
    const { textures: fabricTextures } = useTextureMaterialProps(furnitureMaterialUrls(MATERIAL_REGISTRY.fabric, '#FFFFFF'), .1, .1, false)
    // -------------------------------------------------------------------------
    // DEBUG GLTF MATERIALS / UVs
    // -------------------------------------------------------------------------

    useEffect(() => {
        if (process.env.NEXT_PUBLIC_DEBUG_GLTF !== '1') return
        const found: string[] = []

        cloned.traverse((obj) => {
            const mesh = obj as THREE.Mesh

            if (!mesh.isMesh || !mesh.material) {
                return
            }

            const materials = Array.isArray(mesh.material)
                ? mesh.material
                : [mesh.material]

            materials.forEach((material) => {
                found.push(
                    material.name || '(unnamed)'
                )
            })

            const uv = mesh.geometry?.attributes?.uv

            console.log('[GLTF UV]', {
                model: def.url,
                mesh: mesh.name || '(unnamed mesh)',
                materials: materials.map(
                    material =>
                        material.name || '(unnamed)'
                ),
                hasUV: !!uv,
                uvCount: uv?.count,
            })
        })

        console.log(
            '[GLTF materials]',
            def.url,
            Array.from(new Set(found)),
            'expected slots:',
            def.materialSlots
        )
    }, [
        cloned,
        def,
    ])

    // -------------------------------------------------------------------------
    // APPLY MATERIAL / TEXTURE
    // -------------------------------------------------------------------------

    useEffect(() => {
        const restored: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; materials: THREE.Material[] }[] = []
        const signature=JSON.stringify([f.finishPalette,f.materialTint,f.type,def.materialSlots,overrideMat,
            opacity,itemTransparent,showTextures,cheapGlass,textureScale,
            [textures,woodTextures,fabricTextures].map(maps=>Object.entries(maps).map(([name,texture])=>[name,texture?.uuid]))])
        cloned.traverse((obj) => {
            const mesh = obj as THREE.Mesh

            if (!mesh.isMesh) {
                return
            }

            if (!mesh.geometry || !mesh.material) {
                return
            }

            mesh.castShadow = true
            mesh.receiveShadow = true

            const sourceMaterials = Array.isArray(mesh.material)
                ? mesh.material
                : [mesh.material]

            const newMaterials = sourceMaterials.map((srcMaterial) => acquireSceneMaterial(gl,srcMaterial,signature,() => {
                /*
                 * We expect GLB furniture materials to normally be
                 * MeshStandardMaterial / MeshPhysicalMaterial.
                 *
                 * Clone regardless so we never mutate the original GLB
                 * material.
                 */
                const mat = srcMaterial.clone() as THREE.Material
                if (mat instanceof THREE.MeshPhysicalMaterial) {
                    if (cheapGlass && mat.transmission > 0) {
                        const { transmission, opacity, transparent, depthWrite } = mat
                        mat.userData.pathTracingGlass = { transmission, opacity, transparent, depthWrite }
                    }
                    Object.assign(mat, previewGlassParameters(mat.transmission, mat.opacity, cheapGlass))
                }
                if (!showTextures) removeSurfaceMaps(mat)

                // -------------------------------------------------------------
                // MATERIAL SLOT CHECK
                // -------------------------------------------------------------

                const matName = srcMaterial.name

                const eligible = furnitureOverrideAllowed(matName, def.materialSlots, overrideMat?.category)

                /*
                 * Material slots that aren't intended for furniture
                 * replacement should retain their original material.
                 */
                // -------------------------------------------------------------
                // STANDARD / PHYSICAL MATERIAL
                // -------------------------------------------------------------

                if (
                    mat instanceof THREE.MeshStandardMaterial ||
                    mat instanceof THREE.MeshPhysicalMaterial
                ) {
                    const surface = furnitureSurface(matName)
                    if (surface && (!overrideMat || !eligible)) {
                        const defaults = surface === 'wood' ? woodTextures : surface === 'upholstery' ? fabricTextures : {}
                        if (showTextures) {
                            mat.normalMap ??= defaults.normalMap ?? null
                            mat.roughnessMap ??= defaults.roughnessMap ?? null
                        }
                        applyFurnitureSurface(mat, surface, f.finishPalette, showTextures)
                        if (mat.roughnessMap) mat.roughness = 1
                    }
                    if (/glass|mirror/i.test(matName) && (!overrideMat || !eligible)) applyFurnitureGlazing(mat, f.type === 'mirror')
                    if (overrideMat && eligible) {
                        // The selected finish replaces every surface map on eligible slots.
                        // Keeping old packed metal/roughness or normal maps would contaminate it.
                        mat.map = textures.map ?? null
                        mat.normalMap = textures.normalMap ?? null
                        mat.roughnessMap = textures.roughnessMap ?? null
                        mat.metalnessMap = null
                        mat.aoMap = null
                        mat.vertexColors = false
                        mat.color.set(furnitureMaterialColor(overrideMat, !!textures.map, f.materialTint))
                        mat.roughness = textures.roughnessMap ? 1 : overrideMat.roughness ?? .7
                        mat.metalness = overrideMat.metalness ?? 0
                        for (const texture of Object.values(textures)) {
                            texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
                        }
                    }

                    // ---------------------------------------------------------
                    // OPACITY
                    // ---------------------------------------------------------

                    if (
                        mat.userData.__baseOpacity ===
                        undefined
                    ) {
                        mat.userData.__baseOpacity =
                            mat.opacity
                    }

                    mat.opacity =
                        mat.userData.__baseOpacity *
                        opacity

                    mat.transparent =
                        itemTransparent ||
                        mat.userData.__baseOpacity < 1

                    mat.needsUpdate = true
                }

                return mat
            }))

            /*
             * Preserve the original GLB's multi-material structure.
             */
            restored.push({ mesh, original: mesh.material, materials: newMaterials })
            mesh.material =
                Array.isArray(mesh.material)
                    ? newMaterials
                    : newMaterials[0]
        })

        return () => {
            for (const { mesh, original, materials } of restored) {
                mesh.material = original
                materials.forEach(releaseSceneMaterial)
            }
        }
        /*
         * Cleanup:
         *
         * We intentionally DO NOT dispose the textures here because the
         * useTextureMaterialProps owns and disposes its sampling views.
         * The module cache retains the source images for other instances.
         */
    }, [
        cloned,
        overrideMat,
        f.finishPalette,
        f.materialTint,
        f.type,
        def,
        opacity,
        itemTransparent,
        showTextures,
        cheapGlass,
        textures,
        woodTextures,
        fabricTextures,
        status,
        textureScale,
        gl,
    ])

    // -------------------------------------------------------------------------
    // POINTER EVENTS
    // -------------------------------------------------------------------------

    const handleClick = (e: any) => {
        if (!interactive) {
            return
        }

        e.stopPropagation()

        onSelect?.(f.id)
    }

    const handleOver = (e: any) => {
        if (!interactive) {
            return
        }

        e.stopPropagation()

        setHovered(true)

        document.body.style.cursor = 'pointer'
    }

    const handleOut = (e: any) => {
        if (!interactive) {
            return
        }

        e.stopPropagation()

        setHovered(false)

        document.body.style.cursor = 'auto'
    }
    const { center, bottomY } = useMemo(() => {
        const box = new THREE.Box3().setFromObject(cloned)
        const c = new THREE.Vector3()
        box.getCenter(c)
        return { center: c, bottomY: box.min.y }
    }, [cloned])
    // -------------------------------------------------------------------------
    // DEBUG
    // -------------------------------------------------------------------------
    const clickHandlers = useClickVsDrag(handleClick)

    if (process.env.NEXT_PUBLIC_DEBUG_GLTF === '1') console.log('[GLTFFurnitureMesh]', {
        type: f.type,
        materialId: f.materialId,
        material: overrideMat,
        textureScale,
        status,
        textures: {
            map: !!textures.map,
            normalMap: !!textures.normalMap,
            roughnessMap: !!textures.roughnessMap,
        },
    })

    // -------------------------------------------------------------------------
    // RENDER
    // -------------------------------------------------------------------------

    return (
        <group
            ref={groupRef}
            userData={{ workspaceFurnitureAxes: true }}
            position={[f.x, f.heightOffset ?? 0, f.z]}
            rotation={[
                0,
                furnitureYaw(f.rotation) +
                (f.rotationOffset ?? 0) +
                (def.rotationOffset?.[1] ?? 0),
                0,
            ]}
            scale={scale}
            {...(interactive ? clickHandlers : undefined)}
            onPointerOver={interactive ? handleOver : undefined}
            onPointerOut={interactive ? handleOut : undefined}
        >
            <primitive
                object={cloned}
                position={[
                    -center.x + (def.positionOffset?.[0] ?? 0),
                    -bottomY + (def.positionOffset?.[1] ?? 0),
                    -center.z + (def.positionOffset?.[2] ?? 0),
                ]}
            />
        </group>
    )
}
