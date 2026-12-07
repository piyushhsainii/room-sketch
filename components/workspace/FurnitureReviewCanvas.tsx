'use client'

import { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { FurnitureRenderer } from './FurnitureRenderer'
import { LightPowerControls } from './LightPowerControls'
import { LightsLayer } from './lib/lights/LightsLayer'
import { DEFAULT_FP, type FloorPlanState } from './lib/constants'
import type { FurnitureType, PlacedFurniture } from './lib/furniture-constants'
import { SceneLightsEnabled } from './lib/render-policy'
import { SceneTextures } from './texture/scene-textures'

// Isolated, local-only visual regression scene. No project or account writes.
const furniture: PlacedFurniture[] = []
function item(type: FurnitureType, x: number, z: number, rotation = 0, extra: Partial<PlacedFurniture> = {}) {
    furniture.push({ id: `review-${furniture.length}`, type, x, z, rotation, scale: 1, ...extra })
}
item('sofa', 2.5, 3.7); item('single_sofa', .5, 2.1, -Math.PI / 4)
item('coffee_table', 2.5, 1.9); item('cabinet_bed', 2.5, .1)
item('dining_table', 6.5, 2)
for (const [x, z, r] of [[6.5, .65, Math.PI], [5.15, 2, -Math.PI / 2], [7.85, 2, Math.PI / 2], [6.5, 3.35, 0]]) item('chair', x, z, r)
item('kitchen_sink', 1, 8); item('kitchen_cabinet_base', 2.35, 8); item('kitchen_stove', 3.5, 8)
item('kitchen_cabinet_wall', 1, 8, 0, { heightOffset: 1.6 }); item('kitchen_cabinet_wall', 2.35, 8, 0, { heightOffset: 1.6 })
item('kitchen_island', 2.5, 5.9, 0, { targetWidth: 2, targetDepth: .8, targetHeight: .92 })
for (const x of [1.6, 2.5, 3.4]) item('stool_bar', x, 4.9)
item('desk', 10.4, 8, 0, { workstation: true }); item('desk_chair', 10.4, 6.8, Math.PI)
item('bookcase', 8.5, 8.1)
item('bathtub', 11.2, 3.7); item('toilet', 12.9, 1.3); item('commode', 9, 2, Math.PI / 2)

const initial: FloorPlanState = { ...DEFAULT_FP, furniture, lights: [
    { id: 'living-lamp', type: 'floor_lamp', x: .5, z: 3.7, heightOffset: 0, intensity: 2.8, color: '#FFE0AF', castShadow: false, scale: 1 },
    { id: 'kitchen-pendant', type: 'ceiling_pendant', x: 2.5, z: 5.9, heightOffset: 2.25, intensity: 3.5, color: '#FFE4B7', castShadow: false, scale: 1 },
    { id: 'office-lamp', type: 'ceiling_pendant', x: 10.4, z: 8, heightOffset: 2.25, intensity: 2, color: '#FFE4B7', castShadow: false, scale: .7 },
    { id: 'bath-light', type: 'ceiling_recessed', x: 11.4, z: 2.5, heightOffset: 2.6, intensity: 3.2, color: '#FFF0D7', castShadow: false, scale: 1 },
] }

export function FurnitureReviewCanvas() {
    const [fp, setFp] = useState(initial)
    const [enabled, setEnabled] = useState(true)
    return <main className="fixed inset-0 bg-[#d6d2c9]">
        <div className="absolute left-5 top-5 z-20 rounded-xl bg-white/90 px-5 py-3 text-neutral-800 shadow-sm">
            <h1 className="text-sm font-semibold">Furniture & lighting studio</h1>
            <p className="mt-1 text-xs text-neutral-600">Orbit to inspect. Click a bulb to switch its light.</p>
            <button type="button" className="mt-2 rounded-md border px-3 py-1 text-xs" aria-pressed={enabled}
                onClick={() => setEnabled(value => !value)}>Scene lights: {enabled ? 'on' : 'off'}</button>
        </div>
        <Canvas shadows camera={{ position: [17, 15, -15], fov: 42 }} gl={{ antialias: true }}>
            <color attach="background" args={['#d6d2c9']} />
            <hemisphereLight args={['#e7edf2', '#9e856b', .6]} />
            <directionalLight position={[3, 10, -6]} intensity={1.6} color="#fff0d9" castShadow shadow-mapSize={[2048, 2048]}
                shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15} shadow-normalBias={.035} />
            <SceneTextures.Provider value={true}>
                <SceneLightsEnabled.Provider value={enabled}>
                    <mesh position={[6.5, -.12, 4.3]} receiveShadow><boxGeometry args={[15.5, .24, 10.5]} /><meshStandardMaterial color="#a08668" roughness={.7} /></mesh>
                    <mesh position={[6.5, 1.45, 9.45]} castShadow receiveShadow><boxGeometry args={[15.5, 2.9, .15]} /><meshStandardMaterial color="#ded7c9" roughness={.9} /></mesh>
                    <mesh position={[-1.2, 1.45, 4.3]} castShadow receiveShadow><boxGeometry args={[.15, 2.9, 10.5]} /><meshStandardMaterial color="#ded7c9" roughness={.9} /></mesh>
                    <mesh position={[11.1, .006, 2.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[5.1, 4.8]} /><meshStandardMaterial color="#c9c5bb" roughness={.65} /></mesh>
                    <mesh position={[2.5, .009, 2.1]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[5.4, 4.6]} /><meshStandardMaterial color="#b8ab94" roughness={1} /></mesh>
                    {fp.furniture.map(f => <FurnitureRenderer key={f.id} f={f} />)}
                    <LightsLayer fp={fp} opacity={1} transparent={false} />
                    <LightPowerControls fp={fp} onChange={setFp} />
                </SceneLightsEnabled.Provider>
            </SceneTextures.Provider>
            <ContactShadows position={[6, .012, 4]} scale={26} opacity={.3} blur={2} far={3} frames={1} resolution={512} />
            <OrbitControls target={[6, .7, 4]} maxPolarAngle={Math.PI / 2 - .03} />
        </Canvas>
    </main>
}
