import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, SpotLight } from 'three'
import { resolveLightContainment, lightContains } from '../lib/lights/light-containment'
import { FixtureContainmentRuntime, containmentLightingChunk } from '../lib/lights/containment-shader'
import type { FloorPlanState, EditorRoom } from '../lib/constants'
import type { PlacedLight } from '../lights-constant'

const room: EditorRoom = { id: 'room', label: 'Room', x: 0, z: 0, width: 4, depth: 4, wallThickness: .15 }
const fp = (rooms = [room]) => ({ rooms, roomHeight: 3, lineNodes: [], lineSegments: [], furniture: [], openings: [] }) as unknown as FloorPlanState
const light = (patch: Partial<PlacedLight> = {}): PlacedLight => ({ id: 'light', type: 'ceiling_pendant', x: 2, z: 2, heightOffset: 2.5, scale: 1, color: '#fff', intensity: 3, castShadow: false, ...patch })

test('local light reaches the interior and inward wall face, but not the far face or adjacent room', () => {
    const d = resolveLightContainment(light(), fp())
    expect(lightContains(d, 2, .01, 2)).toBe(true)
    expect(lightContains(d, 3.85, 1.5, 2)).toBe(true)
    expect(lightContains(d, 3.99, 1.5, 2)).toBe(false)
    expect(lightContains(d, 4.2, .01, 2)).toBe(false)
    expect(lightContains(d, 2, 3, 2)).toBe(false)
    expect(lightContains(d, 2, -.15, 2)).toBe(false)
})

test.each(['north', 'south', 'east', 'west'] as const)('%s mounting plane clips its reverse side for inward and outward lights', wall => {
    const p = { north: [2, .075], south: [2, 3.925], east: [3.925, 2], west: [.075, 2] }[wall]
    const normal = { north: [0, 1], south: [0, -1], east: [-1, 0], west: [1, 0] }[wall]
    for (const facingInward of [true, false]) {
        const d = resolveLightContainment(light({ type: 'wall_sconce', roomId: room.id, wall, position: 2, facingInward }), fp())
        const sign = facingInward ? 1 : -1
        expect(lightContains(d, p[0] + normal[0] * sign, 1, p[1] + normal[1] * sign)).toBe(true)
        expect(lightContains(d, p[0] - normal[0] * sign, 1, p[1] - normal[1] * sign)).toBe(false)
    }
})

test('room-edge anchors and custom wall thickness use the same solid-wall containment', () => {
    const d = resolveLightContainment(light({ type: 'shelf_strip', indoorAnchor: { kind: 'room_edge', targetId: 'room', side: 'north', position: 2, level: 'cove' } }), fp([{ ...room, wallThickness: .4 }]))
    expect(lightContains(d, 2, 2.5, .4)).toBe(true)
    expect(lightContains(d, 2, 2.5, .1)).toBe(false)
})

test('segment-mounted lights clip the opposite wall side without a room record', () => {
    const state = fp([])
    state.lineNodes = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }]
    state.lineSegments = [{ id: 'wall', nodeIds: ['a', 'b'], thickness: .15, closed: false, wallType: 'solid' }]
    const d = resolveLightContainment(light({ type: 'wall_sconce', segmentNodeIds: ['a', 'b'], segmentT: .5 }), state)
    expect(lightContains(d, 2, 1, -1)).toBe(true)
    expect(lightContains(d, 2, 1, 1)).toBe(false)
})

test.each(['open', 'railing'] as const)('%s rooms do not become invisible light barriers', wallType => {
    const d = resolveLightContainment(light(), fp([{ ...room, wallType }]))
    expect(lightContains(d, 8, 1, 2)).toBe(true)
})

test('indoor string lights use the actual path-midpoint light instead of x/z defaults', () => {
    const state = fp([{ ...room, x: 10 }])
    state.lineNodes = [{ id: 'a', x: 11, z: 2 }, { id: 'b', x: 13, z: 2 }]
    const d = resolveLightContainment(light({ type: 'string_lights', pathNodeIds: ['a', 'b'], x: undefined, z: undefined }), state)
    expect(lightContains(d, 12, 1, 2)).toBe(true)
    expect(lightContains(d, 16, 1, 2)).toBe(false)
})

test('small enclosed rooms win over overlapping open plan zones', () => {
    const d = resolveLightContainment(light(), fp([{ ...room, id: 'open', wallType: 'open', width: 20, depth: 20 }, room]))
    expect(lightContains(d, 8, 1, 2)).toBe(false)
})

test('containment stays stable when power changes and uses shared shader variants for diffuse and specular', () => {
    expect(resolveLightContainment(light({ enabled: false }), fp())).toEqual(resolveLightContainment(light(), fp()))
    const runtime = new FixtureContainmentRuntime(), root = new Group()
    const a = new MeshStandardMaterial(), b = new MeshPhysicalMaterial()
    root.add(new Mesh(undefined, a), new Mesh(undefined, b))
    runtime.prepare(root)
    const version = a.version, key = a.customProgramCacheKey()
    runtime.prepare(root)
    expect(a.version).toBe(version)
    expect(a.customProgramCacheKey()).toBe(key)
    const shader = { uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: '#include <lights_fragment_begin>' } as any
    a.onBeforeCompile(shader, {} as any)
    expect(shader.uniforms.fixturePointBounds).toBe(runtime.uniforms.fixturePointBounds)
    expect(shader.vertexShader).toContain('instanceMatrix * fixtureWorld')
    expect(shader.vertexShader).toContain('batchingMatrix * fixtureWorld')
    const chunk = containmentLightingChunk()
    expect(chunk.indexOf('fixturePointBounds[ i ]')).toBeLessThan(chunk.indexOf('RE_Direct( directLight'))
    expect(chunk.indexOf('fixturePointBounds[ i ]')).toBeLessThan(chunk.indexOf('getPointLightInfo('))
    expect(chunk).toContain('fixtureSpotPlanes[ i ]')
    expect(chunk).not.toContain('fixtureDirectional')
})

test('uniform slots match Three shadow/projection ordering, camera layers, nested floor elevation and off lights', () => {
    const runtime = new FixtureContainmentRuntime(), scene = new Scene(), floor = new Group(), camera = new PerspectiveCamera()
    floor.userData.fixtureFloorElevation = 7
    const add = <T extends PointLight | SpotLight>(x: number, source: T) => {
        const owner = new Group()
        owner.userData.fixtureContainment = resolveLightContainment(light({ x }), fp([{ ...room, x: x - 2 }]))
        owner.add(source); floor.add(owner); return source
    }
    add(2, new PointLight()); add(8, new PointLight()).castShadow = true
    add(14, new PointLight()).layers.set(1)
    add(20, new SpotLight()).map = {} as any
    scene.add(floor)
    runtime.sync(scene, camera)
    expect(runtime.uniforms.fixturePointBounds.value[0].x).toBeCloseTo(6.146)
    expect(runtime.uniforms.fixturePointBounds.value[1].x).toBeCloseTo(.146)
    expect(runtime.uniforms.fixturePointHeights.value[0].x).toBeCloseTo(6.97)
    expect(runtime.uniforms.fixturePointHeights.value[0].y).toBeCloseTo(9.996)
    expect(runtime.uniforms.fixtureSpotBounds.value[0].x).toBeCloseTo(18.146)
    const first = runtime.uniforms.fixturePointBounds.value[0]
    ;(floor.children[1].children[0] as PointLight).intensity = 0
    runtime.sync(scene, camera)
    expect(runtime.uniforms.fixturePointBounds.value[0]).toBe(first)
})
