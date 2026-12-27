import { FurnitureQuality } from '../lib/furniture-quality'
import { counterDimensions } from '../lib/counter-profile'
import { counterTemplate } from '../lib/counter-geometry'
import { referenceFitHeight } from '../lib/reference-furniture-info'
import { useContext, useEffect, useLayoutEffect, useMemo } from 'react'
import * as T from 'three'
import { useThree } from '@react-three/fiber'
import type { FurnitureRenderer } from '../FurnitureRenderer'
import { getFurnitureFootprintFor } from '../lib/furniture-constants'
import { referenceFurnitureTemplate } from '../lib/reference-furniture'
import { useMirrorFaces } from '../lib/mirror-faces'
import { EnhancedGlass } from '../PreviewGlassMaterial'
import { furnitureYaw } from '../lib/furniture-transform'
import { furnitureGrain, oakRoughness, applyFurnitureSurface, furnitureBodySurface, furnitureMaterialColor, furnitureMaterialUrls } from '../lib/furniture-surface'
import { getMaterialsFor } from '../texture/universalMaterials'
import { SceneTextures } from '../texture/scene-textures'
import { bathFinish } from '../texture/bath-finish'
import { resolvedFurnitureHeight } from '../lib/furniture-dimensions'
import { useTextureMaterialProps } from './furnitureMesh'

import { furnitureRepeat, mapFurnitureUV } from '../lib/furniture-uv'

const materials = new Map(getMaterialsFor('furniture').map(material => [material.id, material]))

export function ReferenceFurnitureMesh({ f, opacity = 1, transparent = false, interactive, onSelect, selected, overlapping }: Parameters<typeof FurnitureRenderer>[0]) {
    const showTextures = useContext(SceneTextures)
    const coatedShower = useContext(EnhancedGlass) && f.type === 'shower'
    const inspectGlass = coatedShower && selected && !transparent && opacity === 1
    const invalidate = useThree(state => state.invalidate)
    const override = f.materialId ? materials.get(f.materialId) : undefined
    const repeat = furnitureRepeat(override, f.textureSize)
    const { textures } = useTextureMaterialProps(furnitureMaterialUrls(override, f.materialTint), repeat, repeat)
    const quality = useContext(FurnitureQuality)
    const { w, d } = getFurnitureFootprintFor(f)
    const wallMounted = f.type === 'mirror' && (f.heightOffset ?? 0) > 0 && d <= .15
    const heightForCounter = f.counterProfile ? resolvedFurnitureHeight(f) : 0
    const { type, counterProfile, variant, forceProcedural } = f
    const counter = useMemo(() => {
        const spec = counterDimensions({ type, counterProfile, variant, forceProcedural }, w, d, heightForCounter)
        return spec && counterTemplate(spec, quality === 'performance')
    }, [w, d, heightForCounter, type, counterProfile, variant, forceProcedural, quality])
    useLayoutEffect(() => counter?.retain(), [counter])
    const { object, size, ownedMaterials } = useMemo(() => {
        const object = (counter?.model ?? referenceFurnitureTemplate(f.type, wallMounted)).clone(true)
        const finishes = new Set<string>()
        object.traverse(node => {
            if (node instanceof T.Mesh) finishes.add(node.material.userData.furnitureSurface ?? node.material.name)
        })
        const target = [furnitureBodySurface(f.type), 'wood', 'upholstery', 'steel', 'stone', 'clay', 'ceramic', 'metal', 'linen', 'black', 'basin', 'brass'].find(name => finishes.has(name))
        const clones = new Map<T.Material, T.MeshStandardMaterial>()
        object.traverse(node => {
            if (!(node instanceof T.Mesh)) return
            const original = node.material as T.MeshStandardMaterial
            if (!clones.has(original)) {
                // Full transmission requires another scene render. Limit it to
                // the selected enclosure and leave other panes in the alpha queue.
                const pane = coatedShower && original.name === 'glass'
                const material = pane ? new T.MeshPhysicalMaterial({
                    name: 'glass', color: '#e3f2f1', roughness: .045, metalness: 0,
                    ior: 1.5, thickness: .012, clearcoat: .35, clearcoatRoughness: .06,
                    envMapIntensity: 1.55, attenuationColor: '#b9e2da', attenuationDistance: .12,
                    transmission: inspectGlass ? .94 : 0, depthWrite: !!inspectGlass,
                    userData: { pathTracingGlass: { transmission: .94, opacity, transparent: transparent || opacity < 1, depthWrite: true } },
                }) : original.clone()
                const surface = material.userData.furnitureSurface
                if (surface) {
                    applyFurnitureSurface(material, surface, f.finishPalette, showTextures)
                    if (showTextures && surface !== 'metal') material.map = furnitureGrain(surface)
                }
                if (quality === 'high' && showTextures && surface === 'wood') {
                    material.roughness = 1
                    material.roughnessMap = oakRoughness()
                    material.normalScale.setScalar(.34)
                }
                if (quality === 'high' && showTextures) {
                    const name = original.name
                    if (name === 'stone' && !material.map) material.map = bathFinish(name)
                    if ((name === 'brass' || name === 'metal' || name === 'steel' || name === 'ceramic') && !material.roughnessMap) {
                        material.roughnessMap = bathFinish(name)
                        material.roughness = 1
                    }
                }
                if (override && (surface ?? original.name) === target) {
                    material.map = material.normalMap = material.roughnessMap = null
                    Object.assign(material, textures)
                    material.userData.woodGrain = override.category === "wood"
                    material.userData.metricFinish = Object.keys(textures).length > 0
                    material.color.set(furnitureMaterialColor(override, !!textures.map, f.materialTint))
                    material.roughness = textures.roughnessMap ? 1 : override.roughness ?? .7
                    material.metalness = override.metalness ?? 0
                }
                material.opacity = pane && inspectGlass ? 1 : original.opacity * opacity
                material.transparent = (original.transparent && !(pane && inspectGlass)) || transparent || opacity < 1
                clones.set(original, material)
            }
            node.material = clones.get(original)!
        })
        return { object, size: new T.Box3().setFromObject(object).getSize(new T.Vector3()), ownedMaterials: [...clones.values()] }
    }, [counter, quality, wallMounted, f.type, f.finishPalette, f.materialTint, showTextures, override, textures, opacity, transparent, coatedShower, inspectGlass])
    useMirrorFaces(object, f.type === 'mirror' || f.type === 'dressing_table')
    useEffect(() => () => ownedMaterials.forEach(material => material.dispose()), [ownedMaterials])
    useEffect(() => { invalidate() }, [object, invalidate])
    // Place countertop accessories above the anchor, without shrinking the cabinet.
    const height = resolvedFurnitureHeight(f, size.y)
    const verticalScale = height / referenceFitHeight(f.type, size.y)
    useLayoutEffect(() => {
        if (override && showTextures) return mapFurnitureUV(object, [w / size.x, verticalScale, d / size.z], true)
    }, [object, override, showTextures, w, d, size, verticalScale])
    return <group position={[f.x, f.heightOffset ?? 0, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]}
        userData={{ workspaceFurnitureAxes: true, __id: f.id, __meshType: f.type }}
        onClick={interactive && onSelect ? event => { event.stopPropagation(); onSelect(f.id) } : undefined}>
        <primitive object={object} scale={[(f.type === 'sofa_l' && f.orientation === 'left' ? -w : w) / size.x, verticalScale, d / size.z]} dispose={null} />
        {interactive && (selected || overlapping) && <mesh position={[0, height / 2, 0]} userData={{ workspaceIgnorePicking: true }}>
            <boxGeometry args={[w + .025, height + .025, d + .025]} />
            <meshBasicMaterial wireframe color={overlapping ? '#f87171' : '#3b82f6'} />
        </mesh>}
    </group>
}
