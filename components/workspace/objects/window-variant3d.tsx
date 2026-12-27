import { createContext, useContext, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { EditorOpening, MATERIAL_REGISTRY } from "../lib/constants"
import * as THREE from 'three'
import { mat } from "../windows/materials"
import { WindowGlass, WindowGlazing, WindowProfile } from "./windows-glass"
import { BayPanel, useBayCapGeometry } from "../hooks/useWindowGeometry"

import { hungSashCenter, sashTrack } from '../windows/profile'

// Include the installation margin in the frame so no light leaks around the jamb.
const INSTALL_GAP = 0.025

function getFrameDimensions(op: EditorOpening) {
    const frameWidth = Math.max(frameT * 2 + 0.03, op.width)
    const frameHeight = Math.max(frameT * 2 + 0.03, op.height)

    return {
        frameWidth,
        frameHeight,
        innerW: frameWidth - frameT * 2,
        innerH: frameHeight - frameT * 2,
    }
}

const frameColor = '#EDE9E0'
const sillColor = '#DCD5C6'
const frameT = 0.045 + INSTALL_GAP
const frameDepth = 0.08

export const DesignedWindowFrames = createContext(false)

function FrameMaterial({ color, roughness, metalness, itemOpacity, itemTransparent }: {
    color: string; roughness?: number; metalness?: number; itemOpacity: number; itemTransparent: boolean
}) {
    const designed = useContext(DesignedWindowFrames)
    const finish = MATERIAL_REGISTRY['window-powder-coated-charcoal']
    return designed
        ? mat(finish.color, { roughness: finish.roughness, metalness: finish.metalness }, itemOpacity, itemTransparent)
        : mat(color, { roughness, metalness }, itemOpacity, itemTransparent)
}

// Smoothly eases a ref toward `target`, mutating `current.current` in place
// and returning the new value. Shared by every animated sub-component below
// so "openAmount" (continuous) and "isOpen" (legacy boolean) both animate
// with the same feel.
function approach(current: React.MutableRefObject<number>, target: number, delta: number, speed = 8) {
    const diff = target - current.current
    if (Math.abs(diff) < 0.001) current.current = target
    else current.current += diff * Math.min(1, delta * speed)
    return current.current
}


function OuterFrame({
    width,
    height,
    itemOpacity,
    itemTransparent,
    color = frameColor,
}: {
    width: number
    height: number
    itemOpacity: number
    itemTransparent: boolean
    color?: string
}) {
    const d = frameDepth

    return (
        <>
            <mesh castShadow receiveShadow>
                <WindowProfile width={width} height={height} rim={frameT} depth={d} />
                <FrameMaterial color={color} roughness={0.42} metalness={0.12} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
            </mesh>

            {/* EXTERIOR SILL */}
            <mesh position={[0, -height / 2 - 0.02, d * 0.33]} castShadow receiveShadow>
                <boxGeometry args={[width, 0.04, d + 0.03]} />
                {mat(sillColor, { roughness: 0.7 }, itemOpacity, itemTransparent)}
            </mesh>

            {/* INTERIOR SILL */}
            <mesh position={[0, -height / 2 + 0.005, -d * 0.33]} castShadow receiveShadow>
                <boxGeometry args={[width - 0.07, 0.012, d * 0.55]} />
                {mat("#F3F1EC", { roughness: 0.6 }, itemOpacity, itemTransparent)}
            </mesh>
        </>
    )
}

// One extruded perimeter leaves the glass clear from both sides.
function GlazedPanel({ width, height, itemOpacity, itemTransparent }: {
    width: number; height: number; itemOpacity: number; itemTransparent: boolean
}) {
    const rim = Math.min(.035, width * .1, height * .1)
    return <>
        <mesh receiveShadow>
            <WindowProfile width={width} height={height} rim={rim} depth={.03} />
            <FrameMaterial color={frameColor} roughness={.5} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
        </mesh>
        <WindowGlass width={width - 2 * rim} height={height - 2 * rim} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
    </>
}

// ── Shared flat sash — a glazed rectangle behind a thin frame, used by
// picture (static), single/double-hung (vertical slide), and sliding
// (horizontal slide). No rotation — that's Phase 2's job. ──
function FlatSash({
    width, height, x, y, z, itemOpacity, itemTransparent,
    interactive, onToggleOpen,
}: {
    width: number; height: number; x: number; y: number; z: number
    itemOpacity: number; itemTransparent: boolean
    interactive?: boolean; onToggleOpen?: () => void
}) {
    return (
        <group
            position={[x, y, z]}
            onClick={interactive && onToggleOpen ? (e: any) => { e.stopPropagation(); onToggleOpen() } : undefined}
            onPointerOver={interactive && onToggleOpen ? () => { document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={interactive && onToggleOpen ? () => { document.body.style.cursor = 'auto' } : undefined}
        >
            <GlazedPanel width={width} height={height} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
        </group>
    )
}

// ── Single-hung — bottom sash slides up within its track by openAmount.
// Top sash is fixed. ──
function SingleHungSashes({
    innerW, innerH, frontZ, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    innerW: number; innerH: number; frontZ: number
    isOpen: boolean; openAmount?: number
    interactive?: boolean; onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const sashH = innerH / 2
    const frac = useRef(0)
    const groupRef = useRef<THREE.Group>(null)
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        const v = approach(frac, target, delta)
        if (frameloop === "demand" && v !== target) invalidate()
        if (groupRef.current) groupRef.current.position.y = hungSashCenter(sashH, v, false, false)
    })

    return (
        <>
            {/* Top sash — fixed */}
            <FlatSash width={innerW} height={sashH} x={0} y={sashH / 2} z={frontZ}
                itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
            {/* Bottom sash — operable, slides up on click */}
            <group ref={groupRef} position={[0, -sashH / 2, 2 * sashTrack]}>
                <FlatSash width={innerW} height={sashH} x={0} y={0} z={frontZ}
                    itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    interactive={interactive} onToggleOpen={onToggleOpen} />
            </group>
        </>
    )
}

// ── Double-hung — both sashes move toward each other/apart, each covering
// half of openAmount's travel so they "meet in the middle" visually. ──
function DoubleHungSashes({
    innerW, innerH, frontZ, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    innerW: number; innerH: number; frontZ: number
    isOpen: boolean; openAmount?: number
    interactive?: boolean; onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const sashH = innerH / 2
    const fracTop = useRef(0)
    const fracBottom = useRef(0)
    const topRef = useRef<THREE.Group>(null)
    const bottomRef = useRef<THREE.Group>(null)
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        const vTop = approach(fracTop, target, delta)
        const vBottom = approach(fracBottom, target, delta)
        if (frameloop === "demand" && (vTop !== target || vBottom !== target)) invalidate()
        if (topRef.current) topRef.current.position.y = hungSashCenter(sashH, vTop, true, true)
        if (bottomRef.current) bottomRef.current.position.y = hungSashCenter(sashH, vBottom, true, false)
    })

    return (
        <>
            <group ref={topRef} position={[0, sashH / 2, 0]}>
                <FlatSash width={innerW} height={sashH} x={0} y={0} z={frontZ}
                    itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    interactive={interactive} onToggleOpen={onToggleOpen} />
            </group>
            <group ref={bottomRef} position={[0, -sashH / 2, 2 * sashTrack]}>
                <FlatSash width={innerW} height={sashH} x={0} y={0} z={frontZ}
                    itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    interactive={interactive} onToggleOpen={onToggleOpen} />
            </group>
        </>
    )
}

// ── Casement sash — hinged on the left edge, swings open continuously via
// openAmount instead of snapping between two fixed angles. ──
function CasementSash({
    width, height, frontZ, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    width: number; height: number; frontZ: number
    isOpen: boolean; openAmount?: number
    interactive?: boolean
    onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const groupRef = useRef<THREE.Group>(null)
    const frac = useRef(0)
    const maxAngle = -Math.PI / 2.4
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        const v = approach(frac, target, delta)
        if (frameloop === "demand" && v !== target) invalidate()
        if (groupRef.current) groupRef.current.rotation.y = v * maxAngle
    })

    return (
        <group
            ref={groupRef}
            position={[-width / 2, 0, frontZ]}
            onClick={interactive && onToggleOpen ? (e: any) => { e.stopPropagation(); onToggleOpen() } : undefined}
            onPointerOver={interactive && onToggleOpen ? () => { document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={interactive && onToggleOpen ? () => { document.body.style.cursor = 'auto' } : undefined}
        >
            <group position={[width / 2, 0, 0]}>
                <GlazedPanel width={width} height={height} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                <mesh position={[width * 0.35, 0, 0.035]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.008, 0.008, 0.09, 8]} />
                    {mat('#B9B9B4', { metalness: 0.6, roughness: 0.3 }, itemOpacity, itemTransparent)}
                </mesh>
            </group>
        </group>
    )
}

// ── Awning sash — hinged on the TOP edge, opens outward/downward on the
// X axis. Structurally a mirror of CasementSash but rotating around a
// horizontal pivot instead of a vertical one. ──
function AwningSash({
    width, height, frontZ, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    width: number; height: number; frontZ: number
    isOpen: boolean; openAmount?: number
    interactive?: boolean
    onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const groupRef = useRef<THREE.Group>(null)
    const frac = useRef(0)
    const maxAngle = Math.PI / 2.6 // opens outward (positive X rotation = bottom edge swings out/down)
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        const v = approach(frac, target, delta)
        if (frameloop === "demand" && v !== target) invalidate()
        if (groupRef.current) groupRef.current.rotation.x = v * maxAngle
    })

    return (
        <group
            ref={groupRef}
            position={[0, height / 2, frontZ]}
            onClick={interactive && onToggleOpen ? (e: any) => { e.stopPropagation(); onToggleOpen() } : undefined}
            onPointerOver={interactive && onToggleOpen ? () => { document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={interactive && onToggleOpen ? () => { document.body.style.cursor = 'auto' } : undefined}
        >
            <group position={[0, -height / 2, 0]}>
                <GlazedPanel width={width} height={height} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                {/* Extension arm hardware, hangs from the bottom edge */}
                <mesh position={[width * 0.3, -height * 0.42, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.006, 0.006, 0.14, 8]} />
                    {mat('#B9B9B4', { metalness: 0.6, roughness: 0.3 }, itemOpacity, itemTransparent)}
                </mesh>
            </group>
        </group>
    )
}

// ── Sliding sash — translates along local X between rest and openAmount
// fraction of its full track offset. ──
function SlidingSash({
    restX, openOffset, y, z, size, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    restX: number; openOffset: number; y: number; z: number
    size: [number, number, number]
    isOpen: boolean; openAmount?: number
    interactive?: boolean
    onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const meshRef = useRef<THREE.Group>(null)
    const frac = useRef(0)
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        const v = approach(frac, target, delta)
        if (frameloop === "demand" && v !== target) invalidate()
        if (meshRef.current) meshRef.current.position.x = restX + v * openOffset
    })

    return (
        <group
            ref={meshRef}
            position={[restX, y, z]}
            onClick={interactive && onToggleOpen ? (e: any) => { e.stopPropagation(); onToggleOpen() } : undefined}
            onPointerOver={interactive && onToggleOpen ? () => { document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={interactive && onToggleOpen ? () => { document.body.style.cursor = 'auto' } : undefined}
        >
            <GlazedPanel width={size[0]} height={size[1]} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
        </group>
    )
}

type WindowProps = {
    op: EditorOpening
    angle: number
    basePos: [number, number, number]
    interactive?: boolean
    onToggleOpen?: () => void
    opacity?: number
    transparent?: boolean
}

export function WindowVariant3D(props: WindowProps) {
    return <WindowGlazing.Provider value={props.op.glazing ?? 'clear'}>
        <WindowGeometry {...props} />
    </WindowGlazing.Provider>
}

function WindowGeometry({
    op, angle, basePos, interactive = false, onToggleOpen,
    opacity = 1, transparent = false,
}: WindowProps) {
    const { frameWidth, frameHeight, innerW, innerH } = getFrameDimensions(op)
    // 'window-fixed' kept as the legacy synonym for picture — see Phase 0 notes.
    const variant = op.variant ?? 'window-fixed'
    const itemOpacity = opacity
    const itemTransparent = transparent || opacity < 1
    const frameFrontZ = 0
    const groupRot: [number, number, number] = [0, -angle, 0]
    const isOpen = !!op.isOpen
    const openAmount = op.openAmount

    switch (variant) {
        case 'window-storefront': {
            const color = '#292B28'
            const panes = Math.max(1, Math.ceil(innerW / 1.35))
            return <group position={basePos} rotation={groupRot}>
                <OuterFrame width={frameWidth} height={frameHeight} color={color} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                <WindowGlass width={innerW} height={innerH} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                {Array.from({ length: panes - 1 }, (_, index) => (
                    <mesh key={index} position={[(index + 1) * innerW / panes - innerW / 2, 0, 0]} castShadow>
                        <boxGeometry args={[0.044, innerH, frameDepth]} />
                        <FrameMaterial color={color} roughness={0.45} metalness={0.25} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    </mesh>
                ))}
            </group>
        }

        case 'window-fixed':
        case 'window-picture': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <group position={[0, 0, frameFrontZ]}>
                        <WindowGlass width={innerW} height={innerH} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    </group>
                </group>
            )
        }

        case 'window-single-hung': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <SingleHungSashes
                        innerW={innerW} innerH={innerH} frontZ={-sashTrack}
                        isOpen={isOpen} openAmount={openAmount}
                        interactive={interactive} onToggleOpen={onToggleOpen}
                        itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    />
                </group>
            )
        }

        case 'window-double-hung': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <DoubleHungSashes
                        innerW={innerW} innerH={innerH} frontZ={-sashTrack}
                        isOpen={isOpen} openAmount={openAmount}
                        interactive={interactive} onToggleOpen={onToggleOpen}
                        itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    />
                </group>
            )
        }

        case 'window-casement': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <CasementSash
                        width={innerW} height={innerH} frontZ={frameFrontZ}
                        isOpen={isOpen} openAmount={openAmount}
                        interactive={interactive} onToggleOpen={onToggleOpen}
                        itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    />
                </group>
            )
        }

        case 'window-awning': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <AwningSash
                        width={innerW} height={innerH} frontZ={frameFrontZ}
                        isOpen={isOpen} openAmount={openAmount}
                        interactive={interactive} onToggleOpen={onToggleOpen}
                        itemOpacity={itemOpacity} itemTransparent={itemTransparent}
                    />
                </group>
            )
        }

        case 'window-sliding': {
            const half = innerW / 2
            const paneW = half * 1.02
            const paneSize: [number, number, number] = [paneW, innerH, 0.02]
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <FlatSash x={-half / 2} y={0} z={-sashTrack} width={half} height={innerH} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <SlidingSash
                        restX={half / 2}
                        openOffset={-half * 0.85}
                        y={0}
                        z={sashTrack}
                        size={paneSize}
                        isOpen={isOpen} openAmount={openAmount}
                        interactive={interactive}
                        onToggleOpen={onToggleOpen}
                        itemOpacity={itemOpacity}
                        itemTransparent={itemTransparent}
                    />
                </group>
            )
        }

        case 'window-bay': {
            const { bayDoorIndex: doorPanelIndex, bayProjection: projectDepth = .45 } =
                op as EditorOpening & { bayDoorIndex?: number; bayProjection?: number }
            const bayW = frameWidth
            const bayH = frameHeight

            const frontW = bayW * 0.62
            const run = (bayW - frontW) / 2
            const sideW = Math.hypot(run, projectDepth)
            const sideAngle = Math.atan2(projectDepth, run)
            const panelH = bayH

            const sideCenter = (frontW + run) / 2
            const panels = [
                { key: 'left', index: 0, width: sideW, x: -sideCenter, z: projectDepth / 2, rotY: -sideAngle },
                { key: 'center', index: 1, width: frontW, x: 0, z: projectDepth, rotY: 0 },
                { key: 'right', index: 2, width: sideW, x: sideCenter, z: projectDepth / 2, rotY: sideAngle },
            ]

            return (
                <group position={basePos} rotation={groupRot}>
                    {panels.map(p => (
                        <group key={p.key} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
                            <BayPanel
                                width={p.width}
                                height={panelH}
                                isDoor={doorPanelIndex === p.index}
                                hingeSign={p.index === 0 ? -1 : 1}
                                isOpen={isOpen}
                                openAmount={openAmount}
                                interactive={interactive}
                                onToggleOpen={onToggleOpen}
                                itemOpacity={itemOpacity}
                                itemTransparent={itemTransparent}
                            />
                        </group>
                    ))}

                    <BayCaps bayW={bayW} bayH={bayH} frontW={frontW} projectDepth={projectDepth} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                </group>
            )
        }

        case 'window-skylight': {
            return (
                <group position={basePos} rotation={groupRot}>
                    <mesh castShadow receiveShadow>
                        <WindowProfile width={frameWidth} height={frameHeight} rim={frameT} depth={.05} />
                        {mat('#3A3A38', { roughness: 0.4, metalness: 0.3 }, itemOpacity, itemTransparent)}
                    </mesh>
                    <WindowGlass width={innerW} height={innerH} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                </group>
            )
        }

        default:
            return (
                <group position={basePos} rotation={groupRot}>
                    <OuterFrame width={frameWidth} height={frameHeight} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    <group position={[0, 0, frameFrontZ]}>
                        <WindowGlass width={innerW} height={innerH} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
                    </group>
                </group>
            )
    }
}

const bayStoneDark = '#8A857A'
const bayRoofColor = '#3A3733'

function BayCaps({ bayW, bayH, frontW, projectDepth, itemOpacity, itemTransparent }: {
    bayW: number; bayH: number; frontW: number; projectDepth: number
    itemOpacity: number; itemTransparent: boolean
}) {
    const roofT = 0.05
    const sillT = 0.10
    const roofTopY = (bayH / 2) + 0.01
    const roofBottomY = roofTopY - roofT
    const sillBottomY = -bayH / 2

    const roofGeo = useBayCapGeometry(bayW, frontW, projectDepth, roofT, 0.18)
    const sillGeo = useBayCapGeometry(bayW, frontW, projectDepth, sillT, 0.15)
    return <>
        <mesh geometry={roofGeo} position={[0, roofBottomY, 0]} castShadow>
            <meshStandardMaterial
                color={bayRoofColor}
                roughness={0.85}
                opacity={itemOpacity}
                transparent={itemTransparent}
                side={THREE.DoubleSide}
            />
        </mesh>

        <mesh geometry={sillGeo} position={[0, sillBottomY - sillT, 0]} castShadow receiveShadow>
            <meshStandardMaterial
                color={bayStoneDark}
                roughness={0.75}
                opacity={itemOpacity}
                transparent={itemTransparent}
                side={THREE.DoubleSide}
            />
        </mesh>
    </>
}
