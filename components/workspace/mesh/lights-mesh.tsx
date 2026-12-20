import * as THREE from 'three'
import { memo, useEffect, useRef, useLayoutEffect, type ReactNode } from 'react'
import { mapFurnitureUV } from '../lib/furniture-uv'
import { LightFixtureType, PlacedLight } from '../lights-constant'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/Addons.js'
import { useFrame, useThree } from '@react-three/fiber'
import { useReducedMotion } from 'motion/react'
import { lightFrame, roomRgbEnabled } from '../lib/rgb-lighting'

/**
 * Initialize once. Required only if RectAreaLight is used elsewhere in the app.
 * Keeping this here is harmless because Three.js guards the shader chunk setup.
 */
RectAreaLightUniformsLib.init()

function FixtureBody({ type, pendantDrop = 0.4, glow = '#FFD6A0', lit = true, shade }: {
    shade?: ReactNode
    type: LightFixtureType; pendantDrop?: number; glow?: string; lit?: boolean
}) {
    switch (type) {
        case 'wall_tube':
            return (
                <group>
                    <mesh position={[0, 0, -0.025]}>
                        <boxGeometry args={[0.92, 0.052, 0.045]} />
                        <meshStandardMaterial color="#343431" roughness={0.55} metalness={0.4} />
                    </mesh>
                    <mesh position={[0, 0, 0.015]} rotation={[0, 0, Math.PI / 2]}>
                        <capsuleGeometry args={[0.025, 0.84, 6, 16]} />
                        <meshStandardMaterial color="#F8F2E8" emissive={glow} emissiveIntensity={lit ? 1.4 : 0} />
                    </mesh>
                </group>
            )
        case 'wall_globe':
            return (
                <group>
                    <mesh position={[0, 0, -0.025]} rotation={[Math.PI / 2, 0, 0]}>
                        <cylinderGeometry args={[0.075, 0.075, 0.045, 24]} />
                        <meshStandardMaterial color="#A57B4C" roughness={0.42} metalness={0.68} />
                    </mesh>
                    <mesh position={[0, -0.055, 0.06]}>
                        <boxGeometry args={[0.03, 0.032, 0.14]} />
                        <meshStandardMaterial color="#A57B4C" roughness={0.42} metalness={0.68} />
                    </mesh>
                    <mesh position={[0, 0.014, 0.12]}>
                        <sphereGeometry args={[0.08, 24, 16]} />
                        <meshStandardMaterial color="#FBF2DF" emissive={glow} emissiveIntensity={lit ? 1.15 : 0} />
                    </mesh>
                </group>
            )
        case 'wall_sconce':
            return (
                <mesh castShadow>
                    <cylinderGeometry args={[0.06, 0.08, 0.14, 16]} />
                    <meshStandardMaterial color="#3A3A38" roughness={0.4} metalness={0.4} />
                </mesh>
            )

        case 'ceiling_pendant':
            return (
                <group>
                    <mesh position={[0, pendantDrop / 2, 0]}>
                        <cylinderGeometry args={[0.009, 0.009, pendantDrop, 8]} />
                        <meshStandardMaterial color="#2A2A28" roughness={0.5} metalness={0.5} />
                    </mesh>
                    <mesh castShadow>
                        <cylinderGeometry args={[0.1, 0.23, 0.21, 24, 1, true]} />
                        <meshStandardMaterial color="#3C3933" roughness={0.54} side={THREE.DoubleSide} />
                    </mesh>
                    <mesh position={[0, -0.098, 0]}>
                        <cylinderGeometry args={[0.204, 0.204, 0.012, 24]} />
                        <meshStandardMaterial color="#F5E6D2" emissive={glow} emissiveIntensity={lit ? 0.85 : 0} roughness={0.58} />
                    </mesh>
                </group>
            )

        case 'ceiling_recessed':
            return (
                <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.09, 0.09, 0.02, 20]} />
                    <meshStandardMaterial color="#E8E8E4" roughness={0.4} metalness={0.1} />
                </mesh>
            )

        case 'track_lighting':
            return (
                <group>
                    <mesh castShadow>
                        <boxGeometry args={[0.9, 0.03, 0.05]} />
                        <meshStandardMaterial color="#2A2A28" roughness={0.4} metalness={0.6} />
                    </mesh>
                    {[-0.3, 0, 0.3].map((xOff, i) => (
                        <group key={i} position={[xOff, -0.06, 0]} rotation={[0.3, 0, 0]}>
                            <mesh castShadow>
                                <cylinderGeometry args={[0.035, 0.045, 0.09, 12]} />
                                <meshStandardMaterial color="#3A3A38" roughness={0.35} metalness={0.6} />
                            </mesh>
                        </group>
                    ))}
                </group>
            )

        case 'chandelier':
            return (
                <group>
                    <mesh position={[0, 0.15, 0]}>
                        <cylinderGeometry args={[0.008, 0.008, 0.3, 6]} />
                        <meshStandardMaterial color="#B8A868" roughness={0.3} metalness={0.7} />
                    </mesh>
                    <mesh>
                        <torusGeometry args={[0.18, 0.012, 8, 24]} />
                        <meshStandardMaterial color="#C9B876" roughness={0.25} metalness={0.75} />
                    </mesh>
                    {Array.from({ length: 6 }, (_, i) => {
                        const a = (i / 6) * Math.PI * 2
                        return (
                            <mesh key={i} position={[Math.cos(a) * 0.18, -0.06, Math.sin(a) * 0.18]}>
                                <sphereGeometry args={[0.03, 10, 10]} />
                                <meshStandardMaterial color="#F0E8D8" roughness={0.5} />
                            </mesh>
                        )
                    })}
                </group>
            )

        case 'spotlight':
            return (
                <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
                    <coneGeometry args={[0.06, 0.11, 16, 1, true]} />
                    <meshStandardMaterial
                        color="#2E2E2C"
                        roughness={0.35}
                        metalness={0.55}
                        side={THREE.DoubleSide}
                    />
                </mesh>
            )

        case 'outdoor_bollard':
            return (
                <mesh castShadow>
                    <cylinderGeometry args={[0.045, 0.05, 0.75, 14]} />
                    <meshStandardMaterial color="#3A3A38" roughness={0.5} metalness={0.4} />
                </mesh>
            )

        case 'string_lights':
            return null

        case 'floor_lamp':
        default:
            return (
                <group>
                    <mesh position={[0, 0.7, 0]} castShadow>
                        <cylinderGeometry args={[0.015, 0.015, 1.3, 10]} />
                        <meshStandardMaterial color="#3A3A38" roughness={0.5} metalness={0.4} />
                    </mesh>
                    <mesh position={[0, 0.02, 0]} castShadow>
                        <cylinderGeometry args={[0.12, 0.14, 0.04, 20]} />
                        <meshStandardMaterial color="#2A2A28" roughness={0.5} metalness={0.3} />
                    </mesh>
                    <mesh position={[0, 1.42, 0]} castShadow>
                        <coneGeometry args={[0.22, 0.32, 20, 1, true]} />
                        {shade ?? <meshStandardMaterial color="#F0E6D0" roughness={0.9} side={THREE.DoubleSide} />}
                    </mesh>
                </group>
            )
    }
}

function bulbLocalPosition(type: LightFixtureType): [number, number, number] {
    switch (type) {
        case 'wall_tube': return [0, 0, 0.05]
        case 'wall_globe': return [0, 0.014, 0.205]
        case 'wall_sconce': return [0, 0, 0]
        case 'ceiling_pendant': return [0, 0, 0]
        case 'ceiling_recessed': return [0, -0.02, 0]
        case 'track_lighting': return [0, -0.1, 0]
        case 'chandelier': return [0, -0.06, 0]
        case 'outdoor_bollard': return [0, 0.36, 0]
        case 'spotlight': return [0, -0.05, 0]
        case 'floor_lamp': return [0, 1.42, 0]
        default: return [0, 0, 0]
    }
}

const SHELF_EMISSIVE_INTENSITY = 4.0
const SHELF_SPOT_DISTANCE = 6
const SHELF_SPOT_ANGLE = 0.95
const SHELF_SPOT_PENUMBRA = 0.8

export const LightFixtureMesh = memo(function LightFixtureMesh({
    light,
    furnitureFinish,
    position,
    rotation = 0,
    selected = false,
    onSelect,
    opacity = 1,
    transparent = false,
    forceCastShadow, ceilingHeight, stripRealLight = true, realLight = true,
}: {
    light: PlacedLight
    furnitureFinish?: ReactNode
    position: [number, number, number]
    rotation?: number
    selected?: boolean
    onSelect?: () => void
    opacity?: number
    transparent?: boolean
    forceCastShadow?: boolean
    ceilingHeight?: number
    stripRealLight?: boolean
    realLight?: boolean
}) {
    const bulbPos = bulbLocalPosition(light.type)
    const scale = light.scale ?? 1
    const targetRef = useRef(new THREE.Object3D())
    const groupRef = useRef<THREE.Group>(null)
    useLayoutEffect(() => {
        const root = groupRef.current
        if (root && furnitureFinish) return mapFurnitureUV(root, root.scale.toArray(), true)
    }, [furnitureFinish, scale, light.width])
    const itemTransparent = transparent || opacity < 1

    const effectiveCastShadow = forceCastShadow ?? false
    const intensity = light.enabled === false ? 0 : Math.max(0, light.intensity)
    const stripMode = roomRgbEnabled() && light.type === 'shelf_strip' ? light.mode : undefined
    const stripGlow = intensity > 0 ? SHELF_EMISSIVE_INTENSITY * (roomRgbEnabled() ? Math.min(1, intensity) : 1) : 0
    const reduceMotion = useReducedMotion()
    const invalidate = useThree(state => state.invalidate)
    const diffuser = useRef<THREE.MeshStandardMaterial>(null)
    const stripSpot = useRef<THREE.SpotLight>(null)
    const animated = !reduceMotion && intensity > 0 && (stripMode === 'breathing' || stripMode === 'rainbow')
    useEffect(() => {
        if (animated) invalidate()
    }, [animated, invalidate])
    useFrame(({ clock, frameloop, invalidate }) => {
        if (!animated || !diffuser.current) return
        const { gain, hue } = lightFrame(stripMode, clock.getElapsedTime())
        diffuser.current.emissiveIntensity = stripGlow * gain
        if (hue !== undefined) {
            diffuser.current.emissive.setHSL(hue, .78, .56)
            diffuser.current.color.copy(diffuser.current.emissive)
            stripSpot.current?.color.copy(diffuser.current.emissive)
        }
        if (stripSpot.current) stripSpot.current.intensity = Math.min(intensity, 3) * 12 * gain
        if (frameloop === 'demand') invalidate()
    })

    /*
     * Opacity changes do not normally need a shader recompile.
     * Only toggle needsUpdate when the transparency state actually changes.
     */
    const previousTransparencyRef = useRef<boolean | null>(null)

    useEffect(() => {
        const root = groupRef.current
        if (!root) return

        root.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return

            const mesh = obj as THREE.Mesh
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]

            for (const mat of mats) {
                if (
                    !(mat instanceof THREE.MeshStandardMaterial) &&
                    !(mat instanceof THREE.MeshPhysicalMaterial)
                ) {
                    continue
                }

                const baseOpacity =
                    mat.userData.__baseOpacity ??
                    (mat.userData.__baseOpacity = mat.opacity)

                const nextTransparent =
                    itemTransparent || baseOpacity < 1

                mat.opacity = baseOpacity * opacity

                if (previousTransparencyRef.current !== nextTransparent) {
                    mat.transparent = nextTransparent
                    mat.needsUpdate = true
                }
            }
        })

        previousTransparencyRef.current = itemTransparent
    }, [opacity, itemTransparent])

    if (light.type === 'string_lights') return null

    const clickHandlers = onSelect
        ? {
            onClick: (e: any) => {
                e.stopPropagation()
                onSelect()
            },
            onPointerOver: () => {
                document.body.style.cursor = 'pointer'
            },
            onPointerOut: () => {
                document.body.style.cursor = 'auto'
            },
        }
        : {}

    /*
     * SHELF STRIP
     *
     * Old implementation:
     *   one point light every ~0.3m
     *
     * New implementation:
     *   one continuous emissive diffuser
     *   + one directional spot for actual room illumination
     *
     * This keeps the fixture visually linear while giving it real light
     * that spreads into the room. The spot is centered on the strip and
     * points toward the side selected by facingInward.
     */
    if (light.type === 'shelf_strip') {
        const w = Math.max(0.1, (light.width ?? 1) * scale)
        const stripIntensity = stripMode === 'music_reactive' ? 0 : intensity

        return (
            <group
                ref={groupRef}
                position={position}
                rotation={[0, rotation, 0]}
                {...clickHandlers}
            >
                {furnitureFinish && <mesh>
                    <boxGeometry args={[w, .048, .018]} />
                    {furnitureFinish}
                </mesh>}
                {/* Physical LED diffuser */}
                <mesh position={[0, 0, 0.018]}>
                    <boxGeometry args={[w * 0.96, 0.032, 0.018]} />
                    <meshStandardMaterial
                        key={`${stripMode}:${light.color}:${reduceMotion}`}
                        ref={diffuser}
                        color={light.color}
                        emissive={light.color}
                        emissiveIntensity={stripIntensity > 0 ? stripGlow : 0}
                        roughness={0.5}
                        metalness={0}
                        toneMapped={false}
                    />
                </mesh>

                {/*
                 * Actual illumination.
                 *
                 * A single spot is intentional:
                 * - 1 light regardless of strip length
                 * - directional, so it does not light through the wall
                 * - real illumination reaches floors/furniture/walls
                 * - no segmented point-light explosion
                 *
                 * The small tilt toward the room is handled by the local
                 * target below.
                 */}
                <primitive
                    object={targetRef.current}
                    position={[0, -1.1, 2.8]}
                />

                {realLight && stripRealLight && <spotLight
                    ref={stripSpot}
                    position={[0, -0.025, 0.055]}
                    target={targetRef.current}
                    color={light.color}
                    intensity={(roomRgbEnabled() ? Math.min(stripIntensity, 3) : stripIntensity) * 12}
                    angle={SHELF_SPOT_ANGLE}
                    penumbra={SHELF_SPOT_PENUMBRA}
                    distance={SHELF_SPOT_DISTANCE}
                    decay={2}
                    castShadow={effectiveCastShadow}
                    shadow-mapSize={[256, 256]}
                    shadow-bias={-0.0005}
                />}

                {selected && (
                    <mesh renderOrder={999}>
                        <boxGeometry args={[w * 1.05, 0.1, 0.1]} />
                        <meshBasicMaterial
                            color="#3B82F6"
                            wireframe
                            transparent
                            opacity={0.7}
                            depthTest={false}
                        />
                    </mesh>
                )}
            </group>
        )
    }

    /*
     * Existing adjustable spotlight.
     *
     * The target is kept as an Object3D so Three.js can calculate the actual
     * cone direction without adding extra per-frame calculations in React.
     */
    if (light.type === 'spotlight') {
        const aimYaw = light.aimRotation ?? 0
        const aimTilt = light.aimTilt ?? -0.3

        return (
            <group
                ref={groupRef}
                position={position}
                rotation={[0, rotation, 0]}
                scale={scale}
                {...clickHandlers}
            >
                <group rotation={[aimTilt, aimYaw, 0]}>
                    <FixtureBody type={light.type} />

                    <mesh position={bulbPos}>
                        <sphereGeometry args={[0.025, 10, 10]} />
                        <meshStandardMaterial
                            color={light.color}
                            emissive={light.color}
                            emissiveIntensity={intensity > 0 ? 2.5 : 0}
                            roughness={0.25}
                            metalness={0.1}
                            toneMapped={false}
                        />
                    </mesh>

                    <primitive
                        object={targetRef.current}
                        position={[0, -3, 0]}
                    />

                    {realLight && <spotLight
                        position={bulbPos}
                        target={targetRef.current}
                        color={light.color}
                        intensity={intensity * 8}
                        angle={0.4}
                        penumbra={0.4}
                        distance={8}
                        decay={2}
                        castShadow={effectiveCastShadow}
                        shadow-mapSize={[256, 256]}
                        shadow-bias={-0.0005}
                        shadow-normalBias={0.05}
                        shadow-radius={2}
                    />}
                </group>

                {selected && (
                    <mesh renderOrder={999}>
                        <sphereGeometry args={[0.1, 12, 12]} />
                        <meshBasicMaterial
                            color="#3B82F6"
                            wireframe
                            transparent
                            opacity={0.7}
                            depthTest={false}
                        />
                    </mesh>
                )}
            </group>
        )
    }

    /*
     * Standard fixtures:
     * exactly ONE point light per fixture.
     *
     * This is deliberately not segmented. The fixture's emissive bulb gives
     * the visual source while this single light provides actual illumination.
     */
    return (
        <group
            ref={groupRef}
            position={position}
            rotation={[0, rotation, 0]}
            scale={scale}
            {...clickHandlers}
        >
            <FixtureBody type={light.type} shade={furnitureFinish} glow={light.color} lit={intensity > 0}
                pendantDrop={ceilingHeight === undefined ? undefined : Math.max(0.015, (ceilingHeight - position[1]) / scale)} />

            {light.type !== 'wall_tube' && light.type !== 'wall_globe' && <mesh position={bulbPos}>
                <sphereGeometry
                    args={[
                        light.type === 'chandelier'
                            ? 0.022
                            : light.type === 'ceiling_recessed'
                                ? 0.07
                                : 0.035,
                        12,
                        12,
                    ]}
                />
                <meshStandardMaterial
                    color={light.color}
                    emissive={light.color}
                    emissiveIntensity={
                        intensity === 0 ? 0 : light.type === 'ceiling_recessed' ? 3.5 : 2.2
                    }
                    roughness={0.25}
                    metalness={0.1}
                    toneMapped={false}
                />
            </mesh>}

            {realLight && <pointLight
                position={bulbPos}
                color={light.color}
                intensity={
                    intensity * (light.type === 'ceiling_recessed' ? 10 : 7)
                }
                decay={2}
                castShadow={effectiveCastShadow}
                shadow-mapSize={[256, 256]}
                shadow-bias={-0.0005}
                shadow-normalBias={0.05}
                shadow-radius={2}
                distance={
                    light.type === 'chandelier'
                        ? 14
                        : light.type === 'outdoor_bollard'
                            ? 8
                            : light.type === 'track_lighting'
                                ? 10
                                : light.type === 'ceiling_recessed'
                                    ? 6
                                    : light.type === 'wall_sconce'
                                        ? 5
                                        : 10
                }
            />}

            {selected && (
                <mesh position={bulbPos} renderOrder={999}>
                    <sphereGeometry args={[0.09, 12, 12]} />
                    <meshBasicMaterial
                        color="#3B82F6"
                        wireframe
                        transparent
                        opacity={0.7}
                        depthTest={false}
                    />
                </mesh>
            )}
        </group>
    )
})
