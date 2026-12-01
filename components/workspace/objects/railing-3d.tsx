import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { PreviewGlassMaterial } from '../PreviewGlassMaterial'
import { RailingStyle } from '../lib/stairs-constants'

export interface RailingStyleConfig {
    style?: 'baluster' | 'glass' | 'cable' | 'solid-panel' | 'criss-cross'
    postSpacing?: number   // baluster/cable spacing target (m)
    railingWidth?: number  // thickness/profile of the rail itself
}

type Vec3 = [number, number, number]

// A single straight railing run between two explicit 3D points, in the
// PARENT's own coordinate frame — no intermediate rotated group. This is
// the same philosophy as SpiralStairs' postTopPoints: compute the real
// world-local points once, then build geometry directly from them, instead
// of composing multiple independent rotations (which is what produced the
// wildly wrong diagonal geometry in the previous pathSegments/rotationY
// version — two separately-signed rotations stacking incorrectly once a
// flight wasn't axis-aligned with the assumed local frame).
export function Railing3D({
    from,
    to,
    color = '#8A8A8A',
    wallRoughness = 0.6,
    height,
    style = 'baluster',
    postSpacing = 0.12,
    railingWidth = 0.05,
}: {
    from: Vec3
    to: Vec3
    color?: string
    wallRoughness?: number
    height?: number
    style?: RailingStyle
    postSpacing?: number
    railingWidth?: number
}) {
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    const dz = to[2] - from[2]
    const horizLen = Math.hypot(dx, dz)
    const railHeight = height ?? 0.9
    const slope = horizLen < 0.01 ? 0 : dy / horizLen
    const panel = useMemo(() => {
        if (horizLen < 0.01 || (style !== 'solid-panel' && style !== 'glass')) return null
        const glass = style === 'glass'
        return new THREE.BoxGeometry(glass ? 0.012 : 0.03, railHeight * (glass ? 0.88 : 0.92), horizLen * 0.98)
            .applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, slope))
    }, [horizLen, railHeight, slope, style])
    useEffect(() => () => panel?.dispose(), [panel])
    if (horizLen < 0.01) return null

    const yaw = Math.atan2(dx, dz)
    const pitch = -Math.atan2(dy, horizLen)
    const railLen = Math.hypot(horizLen, dy)
    const railThickness = railingWidth
    const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]

    // Tilt the rails along the flight and keep their height offsets vertical.
    // Pitching the whole assembly moves its endpoints past the landing.
    const infill: React.ReactNode[] = []
    if (style === 'solid-panel' && panel) {
        infill.push(
            <mesh key="panel" geometry={panel} position={[0, railHeight / 2, 0]} castShadow>
                <meshStandardMaterial color={color} roughness={wallRoughness} metalness={0.1} />
            </mesh>
        )
    } else if (style === 'glass' && panel) {
        infill.push(
            <mesh key="glass" geometry={panel} position={[0, railHeight / 2, 0]} castShadow>
                <PreviewGlassMaterial color={color} roughness={0.05} metalness={0} transmission={0.85} transparent opacity={0.35} />
            </mesh>
        )
    } else if (style === 'criss-cross') {
        const segLen = Math.max(postSpacing, 0.15)
        const count = Math.max(2, Math.round(railLen / segLen))
        for (let i = 0; i < count; i++) {
            const run = horizLen / count
            const z = -horizLen / 2 + (i + 0.5) * run
            const y = slope * z + railHeight / 2
            const up = slope * run + railHeight
            const down = slope * run - railHeight
            infill.push(
                <mesh key={`x1_${i}`} position={[0, y, z]} rotation={[-Math.atan2(up, run), 0, 0]} castShadow>
                    <boxGeometry args={[0.016, 0.016, Math.hypot(run, up)]} />
                    <meshStandardMaterial color={color} roughness={0.4} metalness={0.5} />
                </mesh>
            )
            infill.push(
                <mesh key={`x2_${i}`} position={[0, y, z]} rotation={[-Math.atan2(down, run), 0, 0]} castShadow>
                    <boxGeometry args={[0.016, 0.016, Math.hypot(run, down)]} />
                    <meshStandardMaterial color={color} roughness={0.4} metalness={0.5} />
                </mesh>
            )
        }
    } else if (style === 'cable') {
        const count = Math.max(1, Math.ceil(horizLen / Math.max(postSpacing, .05)))
        for (let i = 0; i <= count; i++) {
            const z = (i / count - .5) * horizLen
            infill.push(<mesh key={`post_${i}`} position={[0, slope * z + railHeight / 2, z]} castShadow>
                <boxGeometry args={[railThickness, railHeight, railThickness]} />
                <meshStandardMaterial color={color} roughness={wallRoughness} metalness={.6} />
            </mesh>)
        }
        for (let i = 1; i <= 5; i++) infill.push(<mesh key={`cable_${i}`} position={[0, railHeight * i / 6, 0]} rotation={[pitch, 0, 0]}>
            <boxGeometry args={[.008, .008, railLen]} />
            <meshStandardMaterial color={color} roughness={.35} metalness={.8} />
        </mesh>)
    } else {
        const spacing = postSpacing
        const count = Math.max(2, Math.round(railLen / spacing))
        for (let i = 0; i <= count; i++) {
            const t = i / count
            const localZ = (t - 0.5) * horizLen
            infill.push(
                <mesh key={`inf_${i}`} position={[0, slope * localZ + railHeight / 2, localZ]} castShadow>
                    <boxGeometry args={[0.02, railHeight, 0.02]} />
                    <meshStandardMaterial color={color} roughness={wallRoughness} metalness={0.2} />
                </mesh>
            )
        }
    }

    return (
        <group position={mid} rotation={[0, yaw, 0]}>
            <mesh position={[0, railHeight, 0]} rotation={[pitch, 0, 0]} castShadow>
                <boxGeometry args={[railThickness, railThickness, railLen]} />
                <meshStandardMaterial color={color} roughness={wallRoughness} metalness={0.2} />
            </mesh>
            <mesh position={[0, 0.04, 0]} rotation={[pitch, 0, 0]} castShadow>
                <boxGeometry args={[railThickness, 0.03, railLen]} />
                <meshStandardMaterial color={color} roughness={wallRoughness} metalness={0.2} />
            </mesh>
            {infill}
        </group>
    )
}

// Convenience wrapper for the flat wall-opening case (unchanged behavior,
// horizontal run of length `len` centered at the group's own origin).
export function FlatRailing3D({ len, ...rest }: { len: number } & Omit<Parameters<typeof Railing3D>[0], 'from' | 'to'>) {
    return <Railing3D from={[0, 0, -len / 2]} to={[0, 0, len / 2]} {...rest} />
}
