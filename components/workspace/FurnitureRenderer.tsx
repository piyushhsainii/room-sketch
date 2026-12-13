import { partGeometry } from './lib/part-geometry'
// FurnitureRenderer.tsx
import { Suspense, useContext, useState } from 'react'
import { resolveFurnitureParts, isCustomAsset, type CustomAssetId } from './lib/custom-furniture'
import { customFurnitureSize, PlacedFurniture } from './lib/furniture-constants'
import { FURNITURE_MODELS } from './mesh/furniture-model-registry'
import { FurnitureMesh, useTextureMaterialProps } from './mesh/furnitureMesh'
import { GLTFFurnitureMesh } from './mesh/GLTFFurnitureMesh'
import { GLTFErrorBoundary } from './GTLFErrorBoundary'
import { Billboard, useTexture } from '@react-three/drei'
import { MATERIAL_REGISTRY } from './lib/constants'
import { isRug, RUG_FINISHES, RUG_TOP_OFFSET, type RugFinish } from './lib/gaming-catalog'
import { DoubleSide } from 'three'
import { SceneTextures } from './texture/scene-textures'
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
    return <LightFixtureMesh light={poweredLight(light, enabled)} position={[f.x, light.heightOffset, f.z]}
        rotation={furnitureYaw(f.rotation, f.rotationOffset)} opacity={opacity} transparent={transparent}
        selected={selected} onSelect={interactive && onSelect ? () => onSelect(f.id) : undefined}
        realLight={realLight} stripRealLight={realLight} forceCastShadow={false} />
}

function CustomFurniture({ f, asset, onSelect, selected, overlapping, interactive, opacity = 1 }: Parameters<typeof FurnitureRenderer>[0] & { asset: CustomAssetId }) {
    const size = customFurnitureSize(f, asset)
    const parts = resolveFurnitureParts(asset, size, f.finishPalette, f.modelParts)
    return <group position={[f.x, f.heightOffset ?? 0, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]}
        userData={{ __id: f.id, __meshType: f.type, workspaceFurnitureAxes: true }}
        onClick={interactive && onSelect ? event => { event.stopPropagation(); onSelect(f.id) } : undefined}>
        {parts.map((part, index) => <mesh key={index} position={part.position} scale={part.size}
            rotation={[part.pitch ?? 0, part.yaw ?? 0, 0]} castShadow={part.alpha === 1} receiveShadow>
            <primitive object={partGeometry(asset, part)} attach="geometry" />
            <meshStandardMaterial color={part.color} metalness={part.metalness}
                roughness={part.alpha < 1 ? .12 : part.metalness >= .5 ? .28 : .65}
                emissive={part.glow ? part.color : '#000000'} emissiveIntensity={part.glow ?? 0}
                opacity={part.alpha * opacity} transparent={part.alpha * opacity < 1} depthWrite={part.alpha === 1} />
        </mesh>)}
        {interactive && (selected || overlapping) && <mesh position={[0, size[1] / 2, 0]}>
            <boxGeometry args={size} />
            <meshBasicMaterial wireframe color={overlapping ? '#F87171' : '#3B82F6'} />
        </mesh>}
    </group>
}

function RugFurniture({ f, opacity = 1, onSelect, interactive }: Parameters<typeof FurnitureRenderer>[0]) {
    const showTextures = useContext(SceneTextures)
    const [width, , depth] = customFurnitureSize(f, f.type as 'gaming_rug_rect' | 'gaming_rug_round')
    const finish = RUG_FINISHES[f.materialId as RugFinish] ?? RUG_FINISHES['rug-fabric']
    const material = MATERIAL_REGISTRY[finish.material]
    const geometry = f.type === 'gaming_rug_round' ? <circleGeometry args={[.5, 48]} /> : <planeGeometry args={[1, 1]} />
    return <group position={[f.x, RUG_TOP_OFFSET, f.z]} rotation={[0, furnitureYaw(f.rotation, f.rotationOffset), 0]} userData={{ __id: f.id, __meshType: f.type }}
        onClick={interactive && onSelect ? event => { event.stopPropagation(); onSelect(f.id) } : undefined}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[width, depth, 1]} receiveShadow>
            {geometry}
            {showTextures ? <GLTFErrorBoundary fallback={<meshStandardMaterial color={finish.color} roughness={material.roughness} />}>
                <Suspense fallback={<meshStandardMaterial color={finish.color} roughness={material.roughness} />}>
                    <RugMaterial material={material} opacity={opacity} />
                </Suspense>
            </GLTFErrorBoundary> : <meshStandardMaterial color={finish.color} roughness={material.roughness}
                side={DoubleSide} polygonOffset polygonOffsetFactor={-1} opacity={opacity} transparent={opacity < 1} />}
        </mesh>
    </group>
}

function RugMaterial({ material, opacity }: { material: typeof MATERIAL_REGISTRY[string]; opacity: number }) {
    const { textures } = useTextureMaterialProps(material.textureUrl ? { map: material.textureUrl,
        ...(material.normalMapUrl && { normalMap: material.normalMapUrl }),
        ...(material.roughnessMapUrl && { roughnessMap: material.roughnessMapUrl }) } : null, 1, 1)
    return <meshStandardMaterial {...textures} color={textures.map ? '#FFFFFF' : material.color}
        roughness={textures.roughnessMap ? 1 : material.roughness}
        side={DoubleSide} polygonOffset polygonOffsetFactor={-1} opacity={opacity} transparent={opacity < 1} />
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
