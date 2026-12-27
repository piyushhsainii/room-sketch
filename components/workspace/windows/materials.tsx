import * as THREE from "three";

export const frameColor = "#F4F2EC";
export const sillColor = "#DDD7CA";

export function mat(
    color: string,
    extra: Partial<THREE.MeshStandardMaterialParameters> = {},
    opacity = 1,
    transparent = false
) {
    return (
        <meshStandardMaterial
            color={color}
            {...extra}
            opacity={opacity}
            transparent={transparent || opacity < 1}
        />
    );
}

export function glassMat(
    itemOpacity = 1,
    finish: 'clear' | 'frosted' | 'smoked' = 'clear',
    enhanced = false
) {
    const { color, opacity, roughness, transmission } = {
        clear: { color: '#DDE9EB', opacity: 0.20, roughness: enhanced ? .045 : .16, transmission: .97 },
        frosted: { color: '#E5ECEE', opacity: 0.72, roughness: 0.68, transmission: .78 },
        smoked: { color: '#56666D', opacity: 0.44, roughness: enhanced ? .11 : .25, transmission: .7 },
    }[finish]
    // A single thin sheet in the viewport. The path tracer restores actual
    // transmission without multiplying it by the navigation alpha.
    return <meshPhysicalMaterial color={color} ior={1.48} metalness={0} envMapIntensity={enhanced ? 1.7 : 1.25}
        thickness={enhanced ? .008 : 0} attenuationColor={color} attenuationDistance={.12}
        vertexColors={enhanced} forceSinglePass
        userData={enhanced ? { pathTracingGlass: { transmission, opacity: itemOpacity, transparent: itemOpacity < 1, depthWrite: true, vertexColors: false } } : {}}
        clearcoat={finish === 'frosted' ? .15 : .7} clearcoatRoughness={roughness}
        transparent opacity={opacity * itemOpacity} roughness={roughness}
        side={THREE.DoubleSide} depthWrite={false} />
}
