import { DEFAULT_FP, DEFAULT_SCENE_CONFIG } from '../lib/constants'
import { LIGHT_FIXTURE_DEFAULTS, type LightFixtureType, type PlacedLight } from '../lights-constant'
import { lightControlPosition, workspaceLights, toggleWorkspaceLight } from '../lib/light-controls'
import { floorPlanStateToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'

test.each(Object.keys(LIGHT_FIXTURE_DEFAULTS) as LightFixtureType[])('%s has a control even when off and outside the real-light budget', type => {
    const fp = structuredClone(DEFAULT_FP)
    fp.lineNodes = [{ id: 'a', x: 1, z: 2 }, { id: 'b', x: 4, z: 5 }]
    const light: PlacedLight = { ...LIGHT_FIXTURE_DEFAULTS[type], id: type, type, scale: 1, castShadow: false,
        enabled: false, x: 2, z: 3, pathNodeIds: type === 'string_lights' ? ['a', 'b'] : undefined }
    fp.lights = [light]
    expect(lightControlPosition(light, fp)?.every(Number.isFinite)).toBe(true)
    const next = toggleWorkspaceLight(fp, light.id)
    expect(next.lights[0]).toMatchObject({ enabled: true, intensity: light.intensity })
    expect(fp.lights[0].enabled).toBe(false)
})

test('legacy furniture sources have controls, saved power and no duplicate IDs', () => {
    const fp = structuredClone(DEFAULT_FP)
    fp.furniture = ['lamp', 'led_strip'].map((type, i) => ({ id: type, type: type as 'lamp' | 'led_strip', x: i, z: 2, rotation: 0, scale: 1 }))
    expect(workspaceLights(fp).map(light => light.type)).toEqual(['floor_lamp', 'shelf_strip'])
    const off = toggleWorkspaceLight(toggleWorkspaceLight(fp, 'lamp'), 'led_strip')
    const restored = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(floorPlanStateToSceneJSON(off, DEFAULT_SCENE_CONFIG)))).fp
    expect(workspaceLights(restored).every(light => light.enabled === false)).toBe(true)
    expect(workspaceLights(toggleWorkspaceLight(restored, 'lamp')).find(light => light.id === 'lamp')?.enabled).toBe(true)
    fp.lights = [workspaceLights(fp)[0]]
    expect(workspaceLights(fp).filter(light => light.id === 'lamp')).toHaveLength(1)
})

test('missing anchors do not create misleading controls at the origin', () => {
    const fp = structuredClone(DEFAULT_FP)
    const light: PlacedLight = { ...LIGHT_FIXTURE_DEFAULTS.wall_sconce, id: 'bad', type: 'wall_sconce', scale: 1, castShadow: false,
        roomId: 'missing', wall: 'north' }
    expect(lightControlPosition(light, fp)).toBeNull()
    expect(lightControlPosition({ ...light, type: 'string_lights', pathNodeIds: ['missing'] }, fp)).toBeNull()
})
