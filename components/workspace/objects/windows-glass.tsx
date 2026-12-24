import { createContext, useContext } from 'react'
import type { EditorOpening } from '../lib/constants'
import { glassMat } from "../windows/materials"
import { EnhancedGlass } from '../PreviewGlassMaterial'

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
        <mesh userData={{ walkBlocker: true }}>
            <planeGeometry args={[width, height]} />
            {glassMat(itemOpacity, finish, enhanced)}
        </mesh>
    )
}
