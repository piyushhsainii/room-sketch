import { createContext, useContext } from 'react'
import type { EditorOpening } from '../lib/constants'
import { glassMat } from "../windows/materials"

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
    return (
        <mesh userData={{ walkBlocker: true }}>
            <planeGeometry args={[width, height]} />
            {glassMat(itemOpacity, finish)}
        </mesh>
    )
}
