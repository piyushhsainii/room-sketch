import { lightIsOn, poweredLight, toggleLightPower } from '../lib/light-power'
import { LIGHT_FIXTURE_DEFAULTS, type PlacedLight } from '../lights-constant'
import { DEFAULT_FP, DEFAULT_SCENE_CONFIG } from '../lib/constants'
import { floorPlanStateToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'

const light: PlacedLight = { id: 'lamp', type: 'floor_lamp', heightOffset: 0, color: '#FFE8C4', intensity: 1.75, castShadow: false, scale: 1 }

test('power cycling preserves a custom brightness, including after JSON persistence', () => {
    const off = toggleLightPower(light)
    expect(off.intensity).toBe(1.75)
    expect(lightIsOn(off)).toBe(false)
    expect(poweredLight(off).intensity).toBe(0)
    const restored = toggleLightPower(JSON.parse(JSON.stringify(off)))
    expect(restored.intensity).toBe(1.75)
    expect(lightIsOn(restored)).toBe(true)
    expect(light.enabled).toBeUndefined()
})

test('legacy zero brightness can be switched on and master power overrides individual power', () => {
    expect(toggleLightPower({ ...light, intensity: 0 }).intensity).toBe(LIGHT_FIXTURE_DEFAULTS.floor_lamp.intensity)
    expect(poweredLight(light, false).intensity).toBe(0)
    expect(poweredLight(light, true)).toBe(light)
})

test('project scene serialization retains individual power and original brightness', () => {
    const fp = { ...structuredClone(DEFAULT_FP), lights: [toggleLightPower(light)] }
    const json = floorPlanStateToSceneJSON(fp, DEFAULT_SCENE_CONFIG)
    const restored = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(json))).fp.lights[0]
    expect(restored.enabled).toBe(false)
    expect(restored.intensity).toBe(1.75)
    expect(toggleLightPower(restored).intensity).toBe(1.75)
})
