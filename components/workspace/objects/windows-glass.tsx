import { createContext, useContext, useEffect, useMemo } from 'react'
import type { EditorOpening } from '../lib/constants'
import { glassMat } from "../windows/materials"
import { EnhancedGlass } from '../PreviewGlassMaterial'
import { windowProfile } from '../windows/profile'

// Cool sky at the head, neutral horizon, muted ground at the sill. Tint
// only the lit component, so the pane stays dark at night and see-through
// from either side. No scenery, emissive fill or transmission render pass.
const paneTint = new Float32Array([
    .62, .81, 1,    .62, .81, 1,
    1, 1, .96,      1, 1, .96,
    .61, .63, .58,  .61, .63, .58,
])

export function WindowProfile({ width, height, rim, depth }: {
    width: number; height: number; rim: number; depth: number
}) {
    const geometry = useMemo(() => windowProfile(width, height, rim, depth), [width, height, rim, depth])
    useEffect(() => () => geometry.dispose(), [geometry])
    return <primitive object={geometry} attach="geometry" />
}

export const WindowGlazing = createContext<NonNullable<EditorOpening['glazing']>>('clear')

export function WindowGlass({
    width,
    height,
    itemOpacity,
}: {
    width: number
    height: number
    itemOpacity: number
    itemTransparent: boolean
}) {
    const finish = useContext(WindowGlazing)
    const enhanced = useContext(EnhancedGlass)
    return (
        <mesh key={enhanced ? 'coated' : 'plain'} userData={{ walkBlocker: true }}>
            <planeGeometry args={[width, height, 1, enhanced ? 2 : 1]}>
                {enhanced && <bufferAttribute attach="attributes-color" args={[paneTint, 3]} />}
            </planeGeometry>
            {glassMat(itemOpacity, finish, enhanced)}
        </mesh>
    )
}
