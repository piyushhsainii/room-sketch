'use client'
import { curtainDrawScale, isCurtain } from '../lib/curtain-placement'
import { CurtainWave } from './CurtainWave'
import {acquireSceneMaterial,releaseSceneMaterial} from '../lib/scene-material-cache'
import { FurnitureQuality, furnitureModelUrl } from '../lib/furniture-quality'
import { useFurnitureDetail } from '../lib/use-furniture-detail'
import { useFurnitureGLTF } from '../lib/use-furniture-gltf'
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { PlacedFurniture } from '../lib/furniture-constants'
import type { FurnitureModelDef } from './furniture-model-registry'

import { getMaterialsFor } from '../texture/universalMaterials'
import { MATERIAL_REGISTRY } from '../lib/constants'
import { useTextureMaterialProps } from './furnitureMesh'
import { useClickVsDrag } from '@/lib/helpers'
import { FURNITURE_SIZE_MULTIPLIER as GLB_DEFAULT_SIZE_MULTIPLIER } from '../lib/custom-furniture'
import { removeSurfaceMaps, SceneTextures } from '../texture/scene-textures'
import { retainFurnitureModel } from '../lib/furniture-model-cache'
import { staticFurnitureTemplate } from '../lib/static-furniture-template'
import { mapFurnitureUV, furnitureRepeat } from '../lib/furniture-uv'
import { mountFurnitureBatch } from '../lib/furniture-batches'
import { furnitureYaw } from '../lib/furniture-transform'
import { resolvedFurnitureHeight } from '../lib/furniture-dimensions'
import { SceneRenderOptimizations } from '../lib/render-policy'
import { CheapPreviewGlass } from '../PreviewGlassMaterial'
import { previewGlassParameters } from '../lib/preview-glass'
import { applyFurnitureGlazing, applyFurnitureSurface, furnitureSurface, furnitureFinishSlots, furnitureMaterialUrls, furnitureMaterialColor } from '../lib/furniture-surface'

const _furnitureMatById = new Map(
    getMaterialsFor('furniture').map(m => [m.id, m])
)

function usePartMaterial(part: NonNullable<PlacedFurniture['partMaterials']>[keyof NonNullable<PlacedFurniture['partMaterials']>], size?: number, assetRepeat?: number) {
    const material = part?.materialId ? _furnitureMatById.get(part.materialId) : undefined
    const tint = part?.tint
    const urls = useMemo(() => furnitureMaterialUrls(material, tint), [material, tint])
    const scale = furnitureRepeat(material, size, assetRepeat)
    const { textures } = useTextureMaterialProps(urls, scale, scale, false)
    return useMemo(() => ({ material, tint, textures }), [material, tint, textures])
}

export function GLTFFurnitureMesh({
    f,
    def,
    instances,
    onBatchUnsupported,
    selected = false,
    interactive = false,
    overlapping = false,
    onSelect,
    opacity = 1,
    transparent = false,
}: {
    f: PlacedFurniture
    def: FurnitureModelDef
    instances?: PlacedFurniture[]
    onBatchUnsupported?: (unsupported: boolean) => void
    selected?: boolean
    interactive?: boolean
    overlapping?: boolean
    onSelect?: (id: string) => void
    opacity?: number
    transparent?: boolean
}) {
    const curtainType = isCurtain(f.type) ? f.type : undefined
    const itemTransparent = transparent || opacity < 1
    const showTextures = useContext(SceneTextures)
    const optimize = useContext(SceneRenderOptimizations)
    const cheapGlass = useContext(CheapPreviewGlass)

    const groupRef = useRef<THREE.Group>(null)

    const [hovered, setHovered] = useState(false)

    const gl = useThree(state=>state.gl)
    const invalidate = useThree(state => state.invalidate)

    // -------------------------------------------------------------------------
    // LOAD GLB
    // -------------------------------------------------------------------------

    const quality = useContext(FurnitureQuality)
    // Keep the same UV islands while orbiting a textured asset.
    const adaptive = optimize && !!def.hasLevels && !(showTextures && (f.materialId || f.partMaterials))
    const detail = useFurnitureDetail(quality, adaptive, f.x, f.heightOffset ?? 0, f.z,
        Math.max(f.targetWidth ?? def.nativeSize[0], f.targetHeight ?? def.nativeSize[1], f.targetDepth ?? def.nativeSize[2]) * (f.scale ?? 1), groupRef)
    const sourceUrl = furnitureModelUrl(def.url, detail, def.hasLevels)
    const { scene, url } = useFurnitureGLTF(sourceUrl)
    useEffect(() => {
        if (def.hasLevels) return retainFurnitureModel(url, scene, useGLTF.clear)
    }, [url, scene, def.hasLevels])

    /*
     * Clone the GLB so that changing materials/textures on this furniture
     * instance does not modify the original cached GLTF scene.
     */
    const cloned = useMemo(() => {
        return (optimize && !curtainType ? staticFurnitureTemplate(scene) : scene).clone(true)
    }, [scene, optimize, curtainType])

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


        const sx = (w / measuredSize[0]) * (def.trueScale ? 1 : GLB_DEFAULT_SIZE_MULTIPLIER)

        const sz =
            (d / measuredSize[2]) *
            (def.trueScale ? 1 : GLB_DEFAULT_SIZE_MULTIPLIER)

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

    const textureScale = furnitureRepeat(overrideMat, f.textureSize, def.textureRepeatOverride)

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
    const woodPart = usePartMaterial(f.partMaterials?.wood, f.textureSize, def.textureRepeatOverride)
    const upholsteryPart = usePartMaterial(f.partMaterials?.upholstery, f.textureSize, def.textureRepeatOverride)
    const metalPart = usePartMaterial(f.partMaterials?.metal, f.textureSize, def.textureRepeatOverride)
    const parts = useMemo(() => ({ wood: woodPart, upholstery: upholsteryPart, metal: metalPart }), [woodPart, upholsteryPart, metalPart])
    const targets = useMemo(() => {
        const names = new Set<string>()
        scene.traverse(node => {
            if (node instanceof THREE.Mesh) for (const mat of [node.material].flat()) names.add(mat.name)
        })
        return furnitureFinishSlots([...names], def.materialSlots, overrideMat?.category)
    }, [scene, def, overrideMat])
    const needed = useMemo(() => {
        const surfaces = new Set<string>()
        scene.traverse(node => {
            if (!(node instanceof THREE.Mesh) || !node.geometry.attributes.uv) return
            for (const mat of [node.material].flat()) {
                const slot = furnitureSurface(mat.name)
                if (slot && !parts[slot].material && (!mat.normalMap || !mat.roughnessMap) &&
                    !(overrideMat && targets.has(mat.name))) {
                    surfaces.add(slot)
                }
            }
        })
        return surfaces
    }, [scene, overrideMat, targets, parts])
    const { textures: woodTextures } = useTextureMaterialProps(needed.has('wood') ? furnitureMaterialUrls(MATERIAL_REGISTRY.wood, '#FFFFFF') : null, .1, .1, false)
    const { textures: fabricTextures } = useTextureMaterialProps(needed.has('upholstery') ? furnitureMaterialUrls(MATERIAL_REGISTRY.fabric, '#FFFFFF') : null, .1, .1, false)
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

    useLayoutEffect(() => {
        const restored: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; materials: THREE.Material[] }[] = []
        const signature=JSON.stringify([f.partMaterials, f.finishPalette,f.materialTint,f.type === 'mirror',def.materialSlots,overrideMat,[...targets],
            opacity,itemTransparent,showTextures,cheapGlass,textureScale,
            [textures,woodTextures,fabricTextures,woodPart.textures,upholsteryPart.textures,metalPart.textures].map(maps=>Object.entries(maps).map(([name,texture])=>[name,texture?.uuid]))])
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

                const surface = furnitureSurface(matName)
                const part = surface ? parts[surface] : undefined
                const activeMaterial = part?.material ?? overrideMat
                const activeTextures = part?.material ? part.textures : textures
                const eligible = !!part?.material || targets.has(matName)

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
                    if (surface && (!activeMaterial || !eligible)) {
                        const defaults = surface === 'wood' ? woodTextures : surface === 'upholstery' ? fabricTextures : {}
                        if (showTextures) {
                            mat.normalMap ??= defaults.normalMap ?? null
                            mat.roughnessMap ??= defaults.roughnessMap ?? null
                        }
                        applyFurnitureSurface(mat, surface, f.finishPalette, showTextures)
                        if (mat.roughnessMap) mat.roughness = 1
                    }
                    if (/glass|mirror/i.test(matName) && (!activeMaterial || !eligible)) applyFurnitureGlazing(mat, f.type === 'mirror')
                    if (activeMaterial && eligible) {
                        // The selected finish replaces every surface map on eligible slots.
                        // Keeping old packed metal/roughness or normal maps would contaminate it.
                        mat.map = activeTextures.map ?? null
                        mat.normalMap = activeTextures.normalMap ?? null
                        mat.roughnessMap = activeTextures.roughnessMap ?? null
                        mat.metalnessMap = null
                        mat.aoMap = null
                        mat.userData.woodGrain = activeMaterial.category === "wood"
                        mat.userData.metricFinish = !!(mat.map || mat.normalMap || mat.roughnessMap)
                        mat.vertexColors = false
                        mat.color.set(furnitureMaterialColor(activeMaterial, !!activeTextures.map, part?.material ? part.tint : part?.tint ?? f.materialTint))
                        mat.roughness = activeTextures.roughnessMap ? 1 : activeMaterial.roughness ?? .7
                        mat.metalness = activeMaterial.metalness ?? 0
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

                if (part?.tint && !part.material && mat instanceof THREE.MeshStandardMaterial) mat.color.set(part.tint)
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

        const restoreUV = showTextures && (overrideMat || f.partMaterials)
            ? mapFurnitureUV(cloned, scale, def.projectTexture) : undefined
        const removeBatch = instances && groupRef.current && mountFurnitureBatch(groupRef.current, cloned, instances, def.rotationOffset?.[1] ?? 0)
        if (instances && !removeBatch) onBatchUnsupported?.(true)
        invalidate()

        return () => {
            if (removeBatch) removeBatch()
            restoreUV?.()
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
        scale,
        targets,
        parts,
        f.partMaterials,
        instances,
        onBatchUnsupported,
        invalidate,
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
            {curtainType && <CurtainWave model={cloned} drawScale={curtainDrawScale(curtainType, f.curtainOpen)} ambient={!itemTransparent} />}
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
