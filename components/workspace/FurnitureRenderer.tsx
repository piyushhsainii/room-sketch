import { partGeometry } from './lib/part-geometry'
// FurnitureRenderer.tsx
import { Suspense, useContext, useLayoutEffect, useRef, useState } from 'react'
import { furnitureRepeat, mapFurnitureUV } from './lib/furniture-uv'
import { furnitureMaterialColor, furnitureMaterialUrls } from './lib/furniture-surface'
import { getMaterialsFor } from './texture/universalMaterials'
import { resolveFurnitureParts, isCustomAsset, type CustomAssetId } from './lib/custom-furniture'
import { customFurnitureSize, PlacedFurniture } from './lib/furniture-constants'
import { FURNITURE_MODELS } from './mesh/furniture-model-registry'
import { FurnitureMesh, useTextureMaterialProps } from './mesh/furnitureMesh'
import { GLTFFurnitureMesh } from './mesh/GLTFFurnitureMesh'
import { GLTFErrorBoundary } from './GTLFErrorBoundary'
import { Billboard, useTexture } from '@react-three/drei'
import { MATERIAL_REGISTRY } from './lib/constants'
import { isRug, RUG_FINISHES, RUG_TOP_OFFSET, type RugFinish } from './lib/gaming-catalog'
import { DoubleSide, type Group } from 'three'
import { furnitureYaw } from './lib/furniture-transform'
import { REFERENCE_FURNITURE } from './lib/reference-furniture'
import { ReferenceFurnitureMesh } from './mesh/ReferenceFurnitureMesh'
import { furnitureLight } from './lib/light-controls'
import { poweredLight } from './lib/light-power'
import { FurnitureSuspended } from './lib/furniture-quality'
import { SceneLightsEnabled } from './lib/render-policy'
import { LightFixtureMesh } from './mesh/lights-mesh'
import type { PlacedLight } from './lights-constant'


export function FurnitureRenderer(props: {
    f: PlacedFurniture
    instances?: PlacedFurniture[]
    selected?: boolean
    interactive?: boolean
    overlapping?: boolean
    onSelect?: (id: string) => void
    opacity?: number
    transparent?: boolean
    realLight?: boolean
}) {
    const { f, instances } = props
    const [unsupported, setUnsupported] = useState(false)
    if (useContext(FurnitureSuspended)) return null
    const legacyLight = furnitureLight(f)
    if (legacyLight) return <LegacyLightFurniture {...props} light={legacyLight} />
    if (isRug(f.type)) return <RugFurniture {...props} />
    if (isCustomAsset(f.type)) return <CustomFurniture {...props} asset={f.type} />
    const def = FURNITURE_MODELS[f.type]

    const fallback = instances
        ? instances.map(item => <FurnitureMesh key={item.id} f={item} />)
        : <FurnitureMesh {...props} />
    if (instances && unsupported) return instances.map(item => <FurnitureRenderer key={item.id} f={item} />)
    return (
        <>
        {REFERENCE_FURNITURE.has(f.type) && !f.forceProcedural && f.variant !== 'classical' ? <ReferenceFurnitureMesh {...props} /> : (!def || f.forceProcedural) ? fallback :
        <GLTFErrorBoundary key={f.type} fallback={<group userData={{ reviewAsset: { asset: f.type, kind: 'model_fallback' } }}>{fallback}</group>}>
            <Suspense fallback={<group userData={{ reviewAsset: { asset: f.type, kind: 'loading' } }}>{fallback}</group>}>
                <GLTFFurnitureMesh {...props} def={def} onBatchUnsupported={setUnsupported} />
            </Suspense>
        </GLTFErrorBoundary>
        }
        {f.workstation && f.type === 'desk' && <WorkstationDetails f={f} opacity={props.opacity ?? 1} />}
        </>
    )
}

function LegacyLightFurniture({ f, light, selected, interactive, onSelect, realLight = true, opacity = 1, transparent = false }: Parameters<typeof FurnitureRenderer>[0] & { light: PlacedLight }) {
    const enabled = useContext(SceneLightsEnabled)
    const finish = finishes.get(f.materialId ?? '')
    const repeat = furnitureRepeat(finish, f.textureSize)
    const { textures } = useTextureMaterialProps(furnitureMaterialUrls(finish, f.materialTint), repeat, repeat)
    return <LightFixtureMesh light={poweredLight(light, enabled)} position={[f.x, light.heightOffset, f.z]}
        furnitureFinish={finish && <meshStandardMaterial key="finish" {...textures} userData={{ metricFinish: true, woodGrain: finish.category === "wood" }}
            color={furnitureMaterialColor(finish, !!textures.map, f.materialTint)} side={DoubleSide}
            metalness={finish.metalness} roughness={textures.roughnessMap ? 1 : finish.roughness} />}
        rotation={furnitureYaw(f.rotation, f.rotationOffset)} opacity={opacity} transparent={transparent}
        selected={selected} onSelect={interactive && onSelect ? () => onSelect(f.id) : undefined}
        realLight={realLight} stripRealLight={realLight} forceCastShadow={false} />
}

const finishes = new Map(getMaterialsFor('furniture').map(m => [m.id, m]))

function CustomFurniture({ f, asset, onSelect, selected, overlapping, interactive, opacity = 1 }: Parameters<typeof FurnitureRenderer>[0] & { asset: CustomAssetId }) {
    const size = customFurnitureSize(f, asset)
    const parts = resolveFurnitureParts(asset, size, f.finishPalette, f.modelParts)
    const root = useRef<Group>(null)
    const finish = finishes.get(f.materialId ?? '')
    const repeat = furnitureRepeat(finish, f.textureSize)
    const { textures } = useTextureMaterialProps(furnitureMaterialUrls(finish, f.materialTint), repeat, repeat)
    const hasBody = parts.some(p => p.alpha === 1 && !p.glow && p.metalness < .5)
    const [w, h, d] = size
    useLayoutEffect(() => {
        if (root.current && Object.keys(textures).length) return mapFurnitureUV(root.current, [1, 1, 1], true)
    }, [textures, asset, w, h, d, f.modelParts, hasBody])
    return <group ref={root} position={[f.x, f.heightOffset ?? 0, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]}
        userData={{ __id: f.id, __meshType: f.type, workspaceFurnitureAxes: true }}
        onClick={interactive && onSelect ? event => { event.stopPropagation(); onSelect(f.id) } : undefined}>
        {parts.map((part, index) => <mesh key={index} position={part.position} scale={part.size}
            rotation={[part.pitch ?? 0, part.yaw ?? 0, 0]} castShadow={part.alpha === 1} receiveShadow>
            <primitive object={partGeometry(asset, part)} attach="geometry" />
            {finish && part.alpha === 1 && !part.glow && (!hasBody || part.metalness < .5)
                ? <meshStandardMaterial key="finish" {...textures} userData={{ metricFinish: true, woodGrain: finish.category === "wood" }}
                    color={furnitureMaterialColor(finish, !!textures.map, f.materialTint)}
                    metalness={finish.metalness ?? 0} roughness={textures.roughnessMap ? 1 : finish.roughness ?? .7}
                    opacity={opacity} transparent={opacity < 1} />
                : <meshStandardMaterial color={part.color} metalness={part.metalness}
                roughness={part.alpha < 1 ? .12 : part.metalness >= .5 ? .28 : .65}
                emissive={part.glow ? part.color : '#000000'} emissiveIntensity={part.glow ?? 0}
                opacity={part.alpha * opacity} transparent={part.alpha * opacity < 1} depthWrite={part.alpha === 1} />}
        </mesh>)}
        {interactive && (selected || overlapping) && <mesh position={[0, size[1] / 2, 0]}>
            <boxGeometry args={size} />
            <meshBasicMaterial wireframe color={overlapping ? '#F87171' : '#3B82F6'} />
        </mesh>}
    </group>
}

function RugFurniture({ f, opacity = 1, onSelect, interactive }: Parameters<typeof FurnitureRenderer>[0]) {
    const [width, , depth] = customFurnitureSize(f, f.type as 'gaming_rug_rect' | 'gaming_rug_round')
    const finish = RUG_FINISHES[f.materialId as RugFinish] ?? RUG_FINISHES['rug-fabric']
    const selected = finishes.get(f.materialId ?? '')
    const material = selected ?? MATERIAL_REGISTRY[finish.material]
    const repeat = furnitureRepeat(material, f.textureSize)
    const { textures } = useTextureMaterialProps(furnitureMaterialUrls(material, f.materialTint), repeat * width, repeat * depth)
    const geometry = f.type === 'gaming_rug_round' ? <circleGeometry args={[.5, 48]} /> : <planeGeometry args={[1, 1]} />
    return <group position={[f.x, RUG_TOP_OFFSET, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]} userData={{ __id: f.id, __meshType: f.type }}
        onClick={interactive && onSelect ? event => { event.stopPropagation(); onSelect(f.id) } : undefined}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[width, depth, 1]} receiveShadow>
            {geometry}
            <meshStandardMaterial {...textures} color={f.materialTint ?? (textures.map ? '#FFFFFF' : selected?.swatch ?? finish.color)}
                roughness={textures.roughnessMap ? 1 : material.roughness} metalness={material.metalness}
                side={DoubleSide} polygonOffset polygonOffsetFactor={-1} opacity={opacity} transparent={opacity < 1} />
        </mesh>
    </group>
}

function WorkstationDetails({ f, opacity }: { f: PlacedFurniture; opacity: number }) {
    const y = (f.heightOffset ?? 0) + (f.targetHeight ?? 0.74) * (f.scale ?? 1)
    return <group position={[f.x, y, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]} scale={f.scale ?? 1}>
        <mesh position={[0, 0.23, -0.18]} castShadow><boxGeometry args={[0.6, 0.34, 0.028]} /><meshStandardMaterial color="#252b2d" roughness={0.42} transparent={opacity < 1} opacity={opacity} /></mesh>
        <mesh position={[0, 0.23, -0.163]}><planeGeometry args={[0.55, 0.29]} /><meshStandardMaterial color="#567b7d" emissive="#27484d" emissiveIntensity={0.16} roughness={0.35} /></mesh>
        <mesh position={[0, 0.07, -0.18]}><boxGeometry args={[0.035, 0.12, 0.03]} /><meshStandardMaterial color="#292e30" roughness={0.4} /></mesh>
        <mesh position={[0, 0.012, -0.17]}><boxGeometry args={[0.2, 0.018, 0.13]} /><meshStandardMaterial color="#292e30" roughness={0.4} /></mesh>
        <mesh position={[0, 0.02, 0.13]}><boxGeometry args={[0.38, 0.018, 0.13]} /><meshStandardMaterial color="#c2c6c0" roughness={0.65} /></mesh>
        <mesh position={[0.3, 0.025, 0.13]}><sphereGeometry args={[0.045, 12, 8]} /><meshStandardMaterial color="#292e30" roughness={0.6} /></mesh>
    </group>
}


function BillboardPreview({ url, f }: { url: string; f: PlacedFurniture }) {
    const texture = useTexture(url)
    const size = 1 * (f.scale ?? 1)
    return (
        <group position={[f.x, (f.heightOffset ?? 0) + size / 2, f.z]}>
            <Billboard>
                <mesh>
                    <planeGeometry args={[size, size]} />
                    <meshBasicMaterial map={texture} transparent opacity={0.85} />
                </mesh>
            </Billboard>
        </group>
    )
}
