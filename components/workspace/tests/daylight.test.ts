import { Box3, PerspectiveCamera, RectAreaLight, Scene, Vector3 } from 'three'
import type { EditorOpening } from '../lib/constants'
import { daylightWindows, fitSunShadow } from '../lib/daylight'
import { FixtureContainmentRuntime, containmentLightingChunk } from '../lib/lights/containment-shader'
import { lightContains } from '../lib/lights/light-containment'

const room = { id: 'bath', label: 'Bath', x: 5, z: 7, width: 4, depth: 4 }
const aperture: EditorOpening = {
    id: 'glass', type: 'window', variant: 'fixed', wall: 'north', roomId: 'bath',
    position: 2, width: 2, height: 1.5, sillHeight: .9, swingDirection: 'inward',
}
const plan = { rooms: [room], roomHeight: 3, lineNodes: [], closedShapes: [], openings: [aperture] }

test.each(['north', 'east', 'south', 'west'] as const)('daylight on %s faces into its room and stops at its walls and ceiling', wall => {
    const [window] = daylightWindows({ ...plan, openings: [{ ...aperture, wall }] }, 'balanced')
    const center = new Vector3(7, 1.65, 9)
    const direction = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), window.rotation)
    expect(center.clone().sub(window.position).normalize().dot(direction)).toBeCloseTo(1)
    expect(lightContains(window.containment, 7, 1.5, 9)).toBe(true)
    expect(lightContains(window.containment, 7, 3.1, 9)).toBe(false)
    expect(lightContains(window.containment, 5.05, 1.5, 9)).toBe(false)
})

test('shared interior panes, doors and unhosted openings receive no sky fill', () => {
    const adjacent = { ...room, id: 'hall', z: room.z - room.depth }
    expect(daylightWindows({ ...plan, rooms: [room, adjacent] }, 'balanced')).toHaveLength(0)
    expect(daylightWindows({ ...plan, openings: [{ ...aperture, type: 'door' }] }, 'high')).toHaveLength(0)
    expect(daylightWindows({ ...plan, rooms: [] }, 'high')).toHaveLength(0)
})

test('budget prioritizes different rooms, then clear aperture area', () => {
    const next = { ...room, id: 'hall', x: 20 }
    const openings: EditorOpening[] = [
        aperture, { ...aperture, id: 'second', wall: 'south' },
        { ...aperture, id: 'dark', glazing: 'smoked', wall: 'east' },
        { ...aperture, id: 'small', roomId: 'hall', width: .8 },
        { ...aperture, id: 'last', wall: 'west', width: 1 },
    ]
    const fp = { ...plan, rooms: [room, next], openings }
    expect(daylightWindows(fp, 'performance')).toHaveLength(0)
    expect(daylightWindows(fp, 'balanced').map(w => w.id)).toEqual(['glass', 'small'])
    expect(daylightWindows(fp, 'high').map(w => w.id)).toEqual(['glass', 'small', 'second', 'last'])
})

test('segment-hosted windows use the footprint of their closed rectangle', () => {
    const lineNodes = [{ id: 'a', x: 5, z: 7 }, { id: 'b', x: 9, z: 7 },
        { id: 'c', x: 9, z: 11 }, { id: 'd', x: 5, z: 11 }]
    const fp = { ...plan, rooms: [], lineNodes, closedShapes: [{ id: 'shape', nodeIds: ['a', 'b', 'c', 'd'] }],
        openings: [{ ...aperture, segmentNodeIds: ['b', 'a'] }] }
    expect(daylightWindows(fp, 'high')[0]).toMatchObject({ dz: 1, room: 'shape' })
})

test('area light uniform slots use the same containment predicate as fixtures', () => {
    const runtime = new FixtureContainmentRuntime(), scene = new Scene()
    const light = new RectAreaLight()
    const [window] = daylightWindows(plan, 'balanced')
    light.userData.fixtureContainment = window.containment
    scene.add(light)
    runtime.sync(scene, new PerspectiveCamera())
    expect(runtime.uniforms.fixtureAreaBounds.value[0].toArray()).toEqual(window.containment.bounds)
    expect(containmentLightingChunk()).toMatch(/fixtureAreaPlanes\[ i \]\)\) \{\s+RE_Direct_RectArea/)
    light.userData.previewDaylight = true
    light.userData.bounce = {r:.1,g:.2,b:.3}
    runtime.sync(scene,new PerspectiveCamera())
    expect(runtime.uniforms.windowBounce.value[0].toArray()).toEqual([.1,.2,.3,0])
    light.userData.previewDaylight = false
    runtime.sync(scene,new PerspectiveCamera())
    expect(runtime.uniforms.windowBounce.value[0].toArray()).toEqual([0,0,0,0])
})

test('off-origin multi-storey buildings stay inside the shadow frustum as the sun moves', () => {
    const bounds = new Box3(new Vector3(500, -4, 700), new Vector3(504, 20, 703))
    for (const vector of [{ x: 1, y: 1.5, z: 1 }, { x: 0, y: -.5, z: 1 }]) {
        const sun = fitSunShadow(bounds, vector, 1024)
        expect(sun.center.toArray()).toEqual([502, 8, 701.5])
        expect(sun.center.distanceTo(bounds.max)).toBeLessThan(sun.extent)
        expect(sun.position.distanceTo(sun.center) + sun.extent).toBeLessThan(sun.far)
        expect(sun.position.y).toBeGreaterThan(sun.center.y)
        expect(fitSunShadow(bounds, vector, 2048).normalBias).toBeLessThan(sun.normalBias)
    }
})
