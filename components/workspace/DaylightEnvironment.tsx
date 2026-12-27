import { memo, useEffect, useMemo, useState } from 'react'
import { Environment, Lightformer } from '@react-three/drei'
import { type Vector3 } from 'three'
import type { SceneQuality } from './hooks/useSceneQuality'
import { useVisualSettings } from './hooks/useVisualSettings'
import { FLOOR_MAT_DEFS, WALL_MAT_DEFS, type FloorPlanState } from './lib/constants'
import { windowVisibility } from './lib/window-visibility'
import { daylightWindows, windowLighting, WindowAreaLight } from './lib/daylight'
import type { SceneWeather, SceneConfig } from './lib/scene-config'
import { weatherAppearance } from './lib/scene-weather'
import { distanceGeometry } from './lib/window-distance'

export function WindowDistance({fp, x, z, radius, night, weather}: {
    fp: FloorPlanState; x: number; z: number; radius: number; night: boolean; weather: SceneWeather
}) {
    const geometry = useMemo(() => distanceGeometry(night, weather !== 'fair'), [night,weather])
    useEffect(() => () => geometry.dispose(), [geometry])
    return <mesh geometry={geometry} visible={false} position={[x,0,z]} scale={radius * 1.4}
        userData={{windowDistance:fp, workspaceIgnorePicking:true}} raycast={() => {}} renderOrder={110}>
        <meshBasicMaterial vertexColors fog={false} />
    </mesh>
}

type Conditions = { quality: SceneQuality; weather: SceneWeather; night: boolean }

/** Drei captures a half-float cube once. Keep its children stable across camera,
 * geometry and selection updates so the renderer can reuse its filtered map. */
export const DaylightEnvironment = memo(function DaylightEnvironment({
    quality, weather, night, golden,
}: Conditions & { golden: boolean }) {
    const overcast = weather !== 'fair'
    const sky = night ? '#96b4ef' : overcast ? '#e0ebfb' : '#e8f3ff'
    const warmth = night ? '#7393d6' : golden ? '#ffbb76' : '#ffe4c4'
    const intensity = (night ? .13 : .52) * weatherAppearance(weather, night).environment
    return (
        <>
        <Environment resolution={quality === 'high' ? 128 : 64} frames={1} background={false}
            environmentIntensity={intensity}>
            <color attach="background" args={[night ? '#17243c' : '#4e535c']} />
            <Lightformer color={sky} intensity={overcast ? 1.7 : 1.35} position={[0, 7, 1]} scale={[16, 12, 1]} />
            <Lightformer color={warmth} intensity={golden ? 1.8 : .85} position={[-7, 2, -3]} scale={[5, 5, 1]} />
            <Lightformer color={night ? '#647ab1' : '#ffe9cf'} intensity={.38} position={[0, -6, 1]} scale={[10, 9, 1]} />
            <Lightformer color={sky} intensity={overcast ? 1.7 : 3.2} position={[6, 3, 5]} scale={[3.5, 5, 1]} />
            <Lightformer color={sky} intensity={overcast ? 1.4 : 5.5} position={[1, 2, -6]} scale={[1.6, 3.5, 1]} />
        </Environment>
        </>
    )
})

/** RectAreaLightUniformsLib is initialized in mesh/lights-mesh. Keep light
 * counts stable through dusk and dawn so scrubbing time does not recompile. */
export function WindowDaylight({ fp, finishes, globalFloorMaterial, globalWallMaterial, quality, enabled, direction, sunColor, weather, night }:
    Conditions & Partial<Pick<SceneConfig, 'globalFloorMaterial' | 'globalWallMaterial'>> &
    { fp: FloorPlanState; finishes: SceneConfig['rooms']; enabled: boolean; direction: Vector3; sunColor: string }) {
    const [settings] = useVisualSettings()
    const { rooms, openings, lineNodes, roomHeight, closedShapes } = fp
    const active = enabled && settings.daylight && quality !== 'performance'
    const windows = useMemo(() => active
        ? daylightWindows({ rooms, openings, lineNodes, roomHeight, closedShapes }, quality) : [],
        [active, rooms, openings, lineNodes, roomHeight, closedShapes, quality])
    const useBounce = settings.bounce && quality === 'high' && !night
    const { furniture } = fp
    const [grid, setGrid] = useState<{
        windows: typeof windows
        furniture: typeof furniture
        samples: ReturnType<typeof windowVisibility>[]
    }>()
    useEffect(() => {
        if (!useBounce || !windows.length || !furniture.length) return
        // Coalesce consecutive edits. Geometry-only visibility is independent
        // of time, weather and material color, so those edits reuse the grid.
        const timer = setTimeout(() => {
            setGrid({ windows, furniture, samples: windows.map(item => windowVisibility(item, furniture)) })
        }, 250)
        return () => clearTimeout(timer)
    }, [windows, furniture, useBounce])
    const lights = useMemo(() => windows.map(() => new WindowAreaLight()), [windows])
    const atmosphere = weatherAppearance(weather, night)
    return windows.map((window, index) => {
        const finish = finishes?.find(f => f.roomId === window.room)
        const { sky, intensity, decay, bounce, gradient } = windowLighting(window, windows, {
            finish: { ...finish, roomId: window.room,
                floorMaterial: finish?.floorMaterial ?? globalFloorMaterial ?? 'plain',
                wallMaterial: finish?.wallMaterial ?? globalWallMaterial ?? 'paint' },
            walls: WALL_MAT_DEFS, floors: FLOOR_MAT_DEFS, openings,
            direction, sunColor, atmosphere, night, bounce: useBounce,
        })
        const visibility = grid?.windows === windows && grid.furniture === furniture ? grid.samples[index] : undefined
        return <primitive key={window.id} object={lights[index]} position={window.position} rotation={[0, window.rotation, 0]}
            color={sky} intensity={intensity} width={window.width * .93} height={window.height * .93}
            userData={{ previewDaylight: true, fixtureContainment: window.containment, bounce, gradient, decay, visibility }} />
    })
}
