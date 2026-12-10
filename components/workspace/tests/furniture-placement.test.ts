import { Box3, Vector3 } from 'three'
import { resolvedFurnitureHeight } from '../lib/furniture-dimensions'
import { getFurnitureFootprintFor, customFurnitureSize, type PlacedFurniture } from '../lib/furniture-constants'
import { positionedFurniture, resolveIndoorAnchor } from '../lib/indoor-anchors'
import { REFERENCE_FURNITURE_HEIGHTS } from '../lib/reference-furniture-info'
import { referenceFurnitureTemplate } from '../lib/reference-furniture'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'
import type { FloorPlanState } from '../lib/constants'

const item = (overrides: Partial<PlacedFurniture> = {}): PlacedFurniture =>
    ({ id: 'host', type: 'desk', x: 4, z: 3, rotation: 0, scale: 1, ...overrides })
const floor = (...furniture: PlacedFurniture[]) => ({ furniture, rooms: [], roomHeight: 6 }) as unknown as FloorPlanState

test.each(Object.keys(REFERENCE_FURNITURE_HEIGHTS))('%s surface-host height agrees with its rendered template', type => {
    const measured = new Box3().setFromObject(referenceFurnitureTemplate(type)).getSize(new Vector3()).y
    expect(REFERENCE_FURNITURE_HEIGHTS[type]).toBeCloseTo(measured, 5)
    const host = item({ type: type as PlacedFurniture['type'], scale: 1.2, heightScale: .8 })
    const expected = (FURNITURE_MODELS[type]?.defaultTargetHeight ?? measured) * .8
    expect(resolvedFurnitureHeight(host)).toBeCloseTo(expected, 5)
    expect(resolveIndoorAnchor({ kind: 'surface', targetId: host.id }, floor(host))?.y).toBeCloseTo(expected, 5)
})

test('explicit height takes precedence over a height multiplier for hosts and renderers', () => {
    const host = item({ type: 'sofa', targetHeight: 1.1, heightScale: .5, scale: 1.2, heightOffset: .2 })
    expect(resolvedFurnitureHeight(host)).toBeCloseTo(1.32)
    expect(resolveIndoorAnchor({ kind: 'surface', targetId: host.id }, floor(host))?.y).toBeCloseTo(1.52)
})

test('GLTF registered target height is honored before legacy native scaling', () => {
    const host = item({ type: 'sofa', variant: 'classical', heightScale: 1.2 })
    expect(resolvedFurnitureHeight(host, .4)).toBeCloseTo(.85 * 1.2)
})

test('custom shape host height uses grounded model bounds', () => {
    const host = item({ type: 'custom_model', scale: 1.5, modelParts: [
        { shape: 'box', position: [0, 3, 0], size: [2, 2, 1] },
    ] })
    expect(resolvedFurnitureHeight(host)).toBe(customFurnitureSize(host, 'custom_model')[1])
    expect(resolveIndoorAnchor({ kind: 'surface', targetId: host.id }, floor(host))?.y).toBe(3)
})

test('reception counter footprint, scaled height and rotated surface placement remain aligned', () => {
    const counter = item({ type: 'cafe_counter', rotation: Math.PI / 2, scale: 1.2 })
    expect(getFurnitureFootprintFor(counter)).toEqual({ w: 3.4 * 1.2, d: .8 * 1.2 })
    const machine = item({ id: 'machine', type: 'cafe_espresso', rotation: 0,
        indoorAnchor: { kind: 'surface', targetId: counter.id, offsetX: .6 } })
    const placed = positionedFurniture(machine, floor(counter, machine))
    expect(placed.x).toBeCloseTo(4)
    expect(placed.z).toBeCloseTo(3.6)
    expect(placed.heightOffset).toBeCloseTo(1.06 * 1.2)
    expect(placed.rotation).toBeCloseTo(Math.PI / 2)
    expect(resolveIndoorAnchor({ kind: 'surface', targetId: counter.id, offsetZ: .5 }, floor(counter))).toBeUndefined()
})

test('nested hosts inherit clockwise plan rotation including model yaw corrections', () => {
    const host = item({ rotation: Math.PI / 2, rotationOffset: Math.PI / 2 })
    const tray = item({ id: 'tray', type: 'work_surface', rotation: Math.PI / 2,
        indoorAnchor: { kind: 'surface', targetId: host.id, offsetX: .4 } })
    const fp = floor(host, tray)
    const placed = positionedFurniture(tray, fp)
    expect(placed.x).toBeCloseTo(4.4)
    expect(placed.z).toBeCloseTo(3)
    expect(placed.rotation).toBeCloseTo(Math.PI / 2)
    const top = resolveIndoorAnchor({ kind: 'surface', targetId: tray.id, offsetX: .2 }, fp)!
    expect(top.x).toBeCloseTo(4.4)
    expect(top.z).toBeCloseTo(3.2)
    expect(top.y).toBeCloseTo(resolvedFurnitureHeight(host) + .75)
})

test('cyclic surface hosts remain unresolved', () => {
    const a = item({ indoorAnchor: { kind: 'surface', targetId: 'b' } })
    const b = item({ id: 'b', indoorAnchor: { kind: 'surface', targetId: 'host' } })
    expect(resolveIndoorAnchor({ kind: 'surface', targetId: 'host' }, floor(a, b))).toBeUndefined()
})
