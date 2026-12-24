import { createContext, useContext } from 'react'
import type { ThreeElements } from '@react-three/fiber'
import { previewGlassParameters } from './lib/preview-glass'

export const CheapPreviewGlass = createContext(false)
export const EnhancedGlass = createContext(false)

export function PreviewGlassMaterial(props: ThreeElements['meshPhysicalMaterial']) {
    const approximate = useContext(CheapPreviewGlass)
    const coated = useContext(EnhancedGlass)
    const transmission = props.transmission ?? 0
    const opacity = props.opacity ?? 1
    return <meshPhysicalMaterial {...props} {...previewGlassParameters(transmission, opacity, approximate)}
        {...coated && transmission > 0 ? {
            ior: props.ior ?? 1.5, thickness: props.thickness ?? .009,
            clearcoat: props.clearcoat ?? .45, clearcoatRoughness: props.roughness ?? .08,
            envMapIntensity: (props.envMapIntensity ?? 1) * 1.3,
            attenuationColor: props.color ?? '#dbecea', attenuationDistance: .12,
        } : {}}
        userData={approximate && transmission > 0 ? {
            ...props.userData,
            pathTracingGlass: { transmission, opacity, transparent: props.transparent ?? false, depthWrite: props.depthWrite ?? true },
        } : props.userData} />
}
