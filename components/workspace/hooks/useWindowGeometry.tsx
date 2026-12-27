import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { mat } from "../windows/materials";
import { WindowGlass, WindowProfile } from "../objects/windows-glass";

const bayStoneColor = '#C9C4B6'

function approach(current: React.MutableRefObject<number>, target: number, delta: number, speed = 8) {
    const diff = target - current.current
    if (Math.abs(diff) < 0.001) current.current = target
    else current.current += diff * Math.min(1, delta * speed)
    return current.current
}

export function BayPanel({
    width, height, isDoor, hingeSign, isOpen, openAmount, interactive, onToggleOpen,
    itemOpacity, itemTransparent,
}: {
    width: number; height: number
    isDoor: boolean; hingeSign: 1 | -1
    isOpen: boolean; openAmount?: number
    interactive?: boolean; onToggleOpen?: () => void
    itemOpacity: number; itemTransparent: boolean
}) {
    const rim = Math.min(.09, width * .25, height * .25)
    const panelGroupRef = useRef<THREE.Group>(null)
    const frac = useRef(0)
    const maxAngle = hingeSign * (Math.PI / 2.2)
    const target = isOpen ? (openAmount ?? 1) : 0

    useFrame(({ frameloop, invalidate }, delta) => {
        if (!isDoor) return
        const v = approach(frac, target, delta)
        if (frameloop === "demand" && v !== target) invalidate()
        if (panelGroupRef.current) panelGroupRef.current.rotation.y = v * maxAngle
    })

    const inner = (
        <>
            <mesh castShadow receiveShadow>
                <WindowProfile width={width} height={height} rim={rim} depth={.09} />
                {mat(bayStoneColor, { roughness: 0.75 }, itemOpacity, itemTransparent)}
            </mesh>
            <WindowGlass width={width - 2 * rim} height={height - 2 * rim} itemOpacity={itemOpacity} itemTransparent={itemTransparent} />
            {isDoor && (
                <mesh position={[-hingeSign * (width / 2 - rim / 2), 0, .05]}>
                    <boxGeometry args={[0.015, height * 0.22, 0.015]} />
                    {mat('#8A8A82', { metalness: 0.6, roughness: 0.3 }, itemOpacity, itemTransparent)}
                </mesh>
            )}
        </>
    )

    if (!isDoor) return <group>{inner}</group>

    return (
        <group
            position={[-hingeSign * (width / 2), 0, 0]}
            onClick={interactive && onToggleOpen ? (e: any) => { e.stopPropagation(); onToggleOpen() } : undefined}
            onPointerOver={interactive && onToggleOpen ? () => { document.body.style.cursor = 'pointer' } : undefined}
            onPointerOut={interactive && onToggleOpen ? () => { document.body.style.cursor = 'auto' } : undefined}
        >
            <group ref={panelGroupRef} position={[hingeSign * (width / 2), 0, 0]}>
                {inner}
            </group>
        </group>
    )
}

export function useBayCapGeometry(bayW: number, frontW: number, projectDepth: number, thickness: number, overhang: number) {
    const geometry = useMemo(() => {
        const cx = 0
        const cz = 0
        function push(x: number, z: number) {
            const dx = x - cx, dz = z - cz
            const len = Math.hypot(dx, dz) || 1
            return [x + (dx / len) * overhang, z + (dz / len) * overhang] as const
        }

        const pts = [
            push(-bayW / 2, 0),
            push(-frontW / 2, -projectDepth),
            push(frontW / 2, -projectDepth),
            push(bayW / 2, 0),
        ]

        const shape = new THREE.Shape()
        shape.moveTo(pts[0][0], pts[0][1])
        for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1])
        shape.closePath()

        const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
        geo.rotateX(-Math.PI / 2)
        geo.computeVertexNormals()
        return geo
    }, [bayW, frontW, projectDepth, thickness, overhang])
    useEffect(() => () => geometry.dispose(), [geometry])
    return geometry
}

