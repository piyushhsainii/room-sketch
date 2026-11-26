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
    finish: 'clear' | 'frosted' | 'smoked' = 'clear'
) {
    const { color, opacity, roughness } = {
        clear: { color: '#B7D6DE', opacity: 0.16, roughness: 0.18 },
        frosted: { color: '#E8EEF0', opacity: 0.78, roughness: 0.85 },
        smoked: { color: '#475B64', opacity: 0.48, roughness: 0.28 },
    }[finish]
    return <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.18}
        transparent opacity={opacity * itemOpacity} roughness={roughness}
        side={THREE.DoubleSide} depthWrite={false} />
}