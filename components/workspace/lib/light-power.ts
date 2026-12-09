import { LIGHT_FIXTURE_DEFAULTS, type PlacedLight } from '../lights-constant'

/** Power is independent of brightness, so switching off never loses a dimmer setting. */
export function lightIsOn(light: PlacedLight) {
    return light.enabled !== false && light.intensity > 0
}

export function toggleLightPower(light: PlacedLight): PlacedLight {
    return lightIsOn(light) ? { ...light, enabled: false } : {
        ...light, enabled: true,
        intensity: light.intensity > 0 ? light.intensity : LIGHT_FIXTURE_DEFAULTS[light.type].intensity,
    }
}

export function poweredLight(light: PlacedLight, masterEnabled = true): PlacedLight {
    return masterEnabled && lightIsOn(light) ? light : { ...light, intensity: 0 }
}
