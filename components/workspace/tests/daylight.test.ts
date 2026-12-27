import { Box3, PerspectiveCamera, RectAreaLight, Scene, Vector3 } from 'three'
import type { EditorOpening } from '../lib/constants'
import { daylightWindows, fitSunShadow, windowLighting } from '../lib/daylight'
import { windowVisibility } from '../lib/window-visibility'
import type { PlacedFurniture } from '../lib/furniture-constants'
import { FixtureContainmentRuntime, containmentLightingChunk } from '../lib/lights/containment-shader'
import { lightContains } from '../lib/lights/light-containment'

const room = { id: 'bath', label: 'Bath', x: 5, z: 7, width: 4, depth: 4 }
const aperture: EditorOpening = {
    id: 'glass', type: 'window', variant: 'fixed', wall: 'north', roomId: 'bath',
    position: 2, width: 2, height: 1.5, sillHeight: .9, swingDirection: 'inward',
}
const plan = { rooms: [room], roomHeight: 3, lineNodes: [], closedShapes: [], openings: [aperture] }

test('inter-surface transfer preserves white flux and absorbs light in a black room', () => {
    const windows = daylightWindows(plan, 'high')
    function reflected(color: string) {
        return windowLighting(windows[0], windows, {
            openings: plan.openings, walls: {}, floors: { plain: { color } },
            finish: { roomId: room.id, wallColor: color, floorMaterial: 'plain', ceilingColor: color },
            direction: new Vector3(0,1,-1).normalize(), sunColor: '#ffffff',
            atmosphere: { sun: 1, environment: 1 }, night: false, bounce: true,
        }).bounce!
    }
    const [left,right,top,bottom] = windows[0].containment.bounds
    expect(reflected('#ffffff').r).toBeCloseTo(.68 * 3 / ((right-left)*(bottom-top)), 6)
    expect(reflected('#000000').toArray()).toEqual([0,0,0])
})

test('bounce tint weights exposed wall area and switches off at night', () => {
    const windows = daylightWindows(plan, 'high')
    const options = {
        openings: plan.openings, walls: {}, floors: {}, direction: new Vector3(0, 1, -1).normalize(),
        sunColor: '#ffffff', atmosphere: { sun: 1, environment: 1 }, night: false, bounce: true,
    }
    const tint = (side: string) => windowLighting(windows[0], windows, {
        ...options, finish: { roomId: 'bath', wallOverrides: { [side]: { color: '#00ff00' } } },
    }).bounce!
    expect(tint('north').r).toBeGreaterThan(tint('south').r)
    expect(tint('north').g).toBeCloseTo(tint('south').g)
    const night = windowLighting(windows[0], windows, { ...options, night: true })
    expect(night.intensity).toBe(0)
    expect(night.bounce).toBeUndefined()
    const shaded = windowLighting(windows[0], windows, { ...options, direction: new Vector3(0, 0, 1) })
    const sunny = windowLighting(windows[0], windows, { ...options, direction: new Vector3(0, 0, -1) })
    expect(shaded.intensity).toBeCloseTo(2.2)
    expect(sunny.intensity).toBeCloseTo(5.6)
    const smoked = daylightWindows({ ...plan, openings: [{ ...aperture, glazing: 'smoked' }] }, 'high')
    expect(windowLighting(smoked[0], smoked, options).intensity)
        .toBeCloseTo(.4 * windowLighting(windows[0], windows, options).intensity)
})

test('directional indirect light follows the sunny wall and floor, and stays nonnegative', () => {
    const windows = daylightWindows(plan, 'high')
    const options = {
        openings: plan.openings, walls: {}, floors: {}, direction: new Vector3(0, 1, -1).normalize(),
        sunColor: '#ffffff', atmosphere: { sun: 1, environment: 1 }, night: false, bounce: true,
    }
    const result = windowLighting(windows[0], windows, options)
    const { x, y, z } = result.gradient!
    expect(y.r).toBeLessThan(0)
    expect(z.r).toBeGreaterThan(0)
    expect(x.r).toBeCloseTo(0)
    expect(Math.hypot(x.r, y.r, z.r)).toBeLessThan(result.bounce!.r)
    const green = windowLighting(windows[0], windows, { ...options,
        finish: { roomId: 'bath', wallOverrides: { south: { color: '#00ff00' } } } })
    expect(green.gradient!.z.g).toBeGreaterThan(green.gradient!.z.r)
    expect(windowLighting(windows[0], windows, { ...options, bounce: false }).gradient).toBeUndefined()
})

test('only tall in-room blockers reduce sky visibility and fill stays bounded', () => {
    const [window] = daylightWindows(plan, 'high')
    const cabinet = { type: 'open_shelving', x: 7, z: 7.7, rotation: 0,
        targetWidth: 2, targetDepth: .35, targetHeight: 2 } as PlacedFurniture
    expect(windowVisibility(window, [{ ...cabinet, targetHeight: 1 }, { ...cabinet, x: 20 }])
        .toArray()).toEqual([1, 1, 1, 1])
    const masked = windowVisibility(window, [cabinet]).toArray()
    expect(masked[2]).toBeLessThan(1)
    expect(Math.min(...masked)).toBeGreaterThanOrEqual(.55)
})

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
    light.userData.gradient = {y:{r:-.02,g:.01,b:0}}
    runtime.sync(scene,new PerspectiveCamera())
    expect(runtime.uniforms.windowGradientY.value[0].toArray()).toEqual([-.02,.01,0,0])
    expect(runtime.uniforms.windowBounce.value[0].toArray()).toEqual([.1,.2,.3,.16])
    light.userData.previewDaylight = false
    runtime.sync(scene,new PerspectiveCamera())
    expect(runtime.uniforms.windowBounce.value[0].toArray()).toEqual([0,0,0,0])
    expect(runtime.uniforms.windowGradientY.value[0].toArray()).toEqual([0,0,0,0])
})

test('off-origin multi-storey buildings stay inside the shadow frustum as the sun moves', () => {
    const bounds = new Box3(new Vector3(500, -4, 700), new Vector3(504, 20, 703))
    for (const vector of [{ x: 1, y: 1.5, z: 1 }, { x: 0, y: -.5, z: 1 }]) {
        const sun = fitSunShadow(bounds, vector, 1024)
        expect(sun.center.distanceTo(new Vector3(502, 8, 701.5))).toBeLessThan(sun.extent / 512)
        expect(sun.center.distanceTo(bounds.max)).toBeLessThan(sun.extent)
        expect(sun.position.distanceTo(sun.center) + sun.extent).toBeLessThan(sun.far)
        expect(sun.position.y).toBeGreaterThan(sun.center.y)
        expect(fitSunShadow(bounds, vector, 2048).normalBias).toBeLessThan(sun.normalBias)
    }
})
