import { createContext, useContext } from 'react'
import type { ThreeElements } from '@react-three/fiber'
import { previewGlassParameters } from './lib/preview-glass'

export const CheapPreviewGlass = createContext(false)

export function PreviewGlassMaterial(props: ThreeElements['meshPhysicalMaterial']) {
    const approximate = useContext(CheapPreviewGlass)
    const transmission = props.transmission ?? 0
    const opacity = props.opacity ?? 1
    return <meshPhysicalMaterial {...props} {...previewGlassParameters(transmission, opacity, approximate)}
        userData={approximate && transmission > 0 ? {
            ...props.userData,
            pathTracingGlass: { transmission, opacity, transparent: props.transparent ?? false, depthWrite: props.depthWrite ?? true },
        } : props.userData} />
}
