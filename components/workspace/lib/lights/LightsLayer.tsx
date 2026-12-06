import { useContext, useMemo } from "react"
import { FloorPlanState } from "../constants"
import {
    resolveLightTransform,
    resolveShadowEligibleLightIds,
} from "./resolveLightPosition"
import { LightFixtureMesh } from "../../mesh/lights-mesh"
import { StringLightsMesh } from "../../mesh/string-lights-mesh"
import { PlacedLight } from "../../lights-constant"

import { SceneLightsEnabled } from '../render-policy'

type LightsLayerProps = {
    fp: FloorPlanState
    opacity: number
    transparent: boolean
    shadowEligibleIds?: Set<string>
    realLightIds?: Set<string>
    stripRealLightIds?: Set<string>
}

export function LightsLayer({
    fp,
    opacity,
    transparent,
    shadowEligibleIds: sceneShadowIds,
    stripRealLightIds,
    realLightIds,
}: LightsLayerProps) {
    const enabled = useContext(SceneLightsEnabled)
    const shadowEligibleIds = useMemo(
        () => sceneShadowIds ?? resolveShadowEligibleLightIds(fp),
        [sceneShadowIds, fp]
    )

    const { stringLights, otherLights } = useMemo(() => {
        const stringLights: PlacedLight[] = []
        const otherLights: PlacedLight[] = []

        for (const light of fp.lights ?? []) {
            if (light.type === "string_lights") {
                stringLights.push(light)
            } else {
                otherLights.push(light)
            }
        }

        return { stringLights, otherLights }
    }, [fp.lights])

    return (
        <>
            {stringLights.map((light) => (
                <group key={light.id} userData={{ workspaceId: light.id }}>
                    <StringLightsMesh
                        light={enabled ? light : { ...light, intensity: 0 }}
                        fp={fp}
                        realLight={realLightIds?.has(light.id) ?? true}
                    />
                </group>
            ))}

            {otherLights.map((light) => {
                const t = resolveLightTransform(light, fp)

                if (!t) return null

                return (
                    <group key={light.id} userData={{ workspaceId: light.id }}>
                        <LightFixtureMesh
                            light={enabled ? light : { ...light, intensity: 0 }}
                            realLight={realLightIds?.has(light.id) ?? true}
                            position={t.pos}
                            rotation={t.rot}
                            opacity={opacity}
                            transparent={transparent}
                            forceCastShadow={shadowEligibleIds.has(light.id)}
                            ceilingHeight={fp.roomHeight}
                            stripRealLight={stripRealLightIds?.has(light.id) ?? true}
                        />
                    </group>
                )
            })}
        </>
    )
}
