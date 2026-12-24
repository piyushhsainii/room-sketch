import { memo, useEffect, useMemo, useState } from 'react'
import { Environment, Lightformer } from '@react-three/drei'
import { BackSide, Color, SRGBColorSpace, TextureLoader, type Texture, type Vector3 } from 'three'
import type { SceneQuality } from './hooks/useSceneQuality'
import { useVisualSettings } from './hooks/useVisualSettings'
import type { FloorPlanState } from './lib/constants'
import { daylightWindows } from './lib/daylight'
import type { SceneWeather, SceneConfig } from './lib/scene-config'
import { weatherAppearance } from './lib/scene-weather'

type Conditions = { quality: SceneQuality; weather: SceneWeather; night: boolean }

// Camera-relative backdrop. The same orientation is baked into the filtered
// lighting cube, including when the reflection camera looks through glass.
function Landscape({ map, golden, probe = false }: {map: Texture; golden: boolean; probe?: boolean}) {
    const uniforms = useMemo(() => ({
        panorama: {value:map},
        tint: {value:new Color(golden ? '#ffddbc' : '#ffffff').multiplyScalar(probe ? .48 : 2.25)},
    }), [map, golden, probe])
    return <mesh frustumCulled={false} renderOrder={-900} raycast={()=>{}} userData={{workspaceIgnorePicking:true}}>
        <sphereGeometry args={[1,32,16]} />
        <shaderMaterial side={BackSide} uniforms={uniforms} depthWrite={false}
            vertexShader={`varying vec3 ray;
                void main(){
                    ray=position;
                    vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
                    gl_Position=p.xyww;
                }`}
            fragmentShader={`varying vec3 ray;
                uniform sampler2D panorama;
                uniform vec3 tint;
                void main(){
                    vec3 d=normalize(ray);
                    float u=fract(atan(d.z,d.x)*.15915494+.88);
                    float v=asin(clamp(d.y,-1.,1.))*.31830989+.5;
                    float seam=smoothstep(.0,.025,min(u,1.-u));
                    vec3 c=texture2D(panorama,vec2(u,v)).rgb;
                    if(seam<1.) c=mix(texture2D(panorama,vec2(1.-u,v)).rgb,c,.5+.5*seam);
                    gl_FragColor=vec4(c*tint,1.);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`} />
    </mesh>
}

export function useLandscape(enabled: boolean) {
    const [settings] = useVisualSettings()
    const active = enabled && settings.landscape
    const [loaded,setLoaded] = useState<Texture>()
    useEffect(()=>{
        if (!active) {
            setLoaded(undefined)
            return
        }
        let cancelled=false
        const texture=new TextureLoader().load('/meadow-panorama.webp',map=>{
            if (!cancelled) { map.colorSpace=SRGBColorSpace; setLoaded(map) }
        },undefined,()=>{ if (!cancelled) setLoaded(undefined) })
        return ()=>{ cancelled=true; texture.dispose() }
    },[active])
    return active ? loaded : undefined
}

/** Drei captures a half-float cube once. Keep its children stable across camera,
 * geometry and selection updates so the renderer can reuse its filtered map. */
export const DaylightEnvironment = memo(function DaylightEnvironment({
    quality, weather, night, golden, landscape,
}: Conditions & { golden: boolean; landscape?: Texture }) {
    const overcast = weather !== 'fair'
    const sky = night ? '#96b4ef' : overcast ? '#e0ebfb' : '#e8f3ff'
    const warmth = night ? '#7393d6' : golden ? '#ffbb76' : '#ffe4c4'
    const intensity = (night ? .13 : .52) * weatherAppearance(weather, night).environment
    return (
        <>
        {landscape && <Landscape map={landscape} golden={golden}/>}
        <Environment resolution={quality === 'high' ? 128 : 64} frames={1} background={false}
            environmentIntensity={intensity}>
            <color attach="background" args={[night ? '#17243c' : '#4e535c']} />
            {landscape && <Landscape map={landscape} golden={golden} probe/>}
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
export function WindowDaylight({ fp, finishes, quality, enabled, direction, sunColor, weather, night }:
    Conditions & { fp: FloorPlanState; finishes: SceneConfig['rooms']; enabled: boolean; direction: Vector3; sunColor: string }) {
    const [settings] = useVisualSettings()
    const { rooms, openings, lineNodes, roomHeight, closedShapes } = fp
    const active = enabled && settings.daylight && quality !== 'performance'
    const windows = useMemo(() => active
        ? daylightWindows({ rooms, openings, lineNodes, roomHeight, closedShapes }, quality) : [],
        [active, rooms, openings, lineNodes, roomHeight, closedShapes, quality])
    const atmosphere = weatherAppearance(weather, night)
    return windows.map(window => {
        const facing = Math.max(0, -direction.x * window.dx - direction.z * window.dz)
        const direct = facing * atmosphere.sun
        const sky = new Color('#ddecff').lerp(new Color(sunColor), .2 + .65 * direct)
        const intensity = night ? 0 : (2.2 * atmosphere.environment + 1.6 * direct) * window.transmission
        // Broad diffuse approximation. Cap the contribution of multiple apertures.
        const [l,r,t,b] = window.containment.bounds
        const area = Math.max(1,(r-l)*(b-t))
        const total = windows.reduce((sum,w) => sum + (w.room===window.room ? w.area : 0),0)
        const tint = finishes?.find(f => f.roomId===window.room)?.wallColor
        const bounce = settings.bounce && quality==='high'
            ? new Color('#fff0da').lerp(new Color(tint || '#ffffff'),.32)
                .multiplyScalar(.36 * window.width * window.height / Math.max(area,total*3))
            : undefined
        return <rectAreaLight key={window.id} position={window.position} rotation={[0, window.rotation, 0]}
            color={sky} intensity={intensity} width={window.width * .93} height={window.height * .93}
            userData={{ previewDaylight: true, fixtureContainment: window.containment, bounce }} />
    })
}
