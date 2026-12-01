import { createContext, useContext } from 'react'
import type { ThreeElements } from '@react-three/fiber'
import { previewGlassParameters } from './lib/preview-glass'

export const CheapPreviewGlass = createContext(false)

export function PreviewGlassMaterial(props: ThreeElements['meshPhysicalMaterial']) {
    const approximate = useContext(CheapPreviewGlass)
    return <meshPhysicalMaterial {...props} {...previewGlassParameters(props.transmission ?? 0, props.opacity ?? 1, approximate)} />
}
