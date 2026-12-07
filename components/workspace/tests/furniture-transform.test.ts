import { readFileSync } from 'fs'
import { resolve } from 'path'
import { Vector3 } from 'three'
import { furnitureYaw } from '../lib/furniture-transform'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'
import { resolveIndoorAnchor } from '../lib/indoor-anchors'
import type { FloorPlanState } from '../lib/constants'

test.each([
    [0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0], [45, Math.SQRT1_2, -Math.SQRT1_2],
])('plan rotation %s faces the same direction in 3D', (degrees, x, z) => {
    const front = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), furnitureYaw(degrees * Math.PI / 180))
    expect(front.x).toBeCloseTo(x)
    expect(front.z).toBeCloseTo(z)
})

test.each(['sofa', 'single_sofa', 'chair', 'lounge_recliner'])('%s model backrest stays behind the floor-plan front edge', type => {
    const def = FURNITURE_MODELS[type]!
    const bytes = readFileSync(resolve(process.cwd(), 'public' + def.url))
    const jsonLength = bytes.readUInt32LE(12)
    const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString())
    const attribute = json.accessors[json.meshes[0].primitives[0].attributes.POSITION]
    const view = json.bufferViews[attribute.bufferView]
    const centerZ = (attribute.min[2] + attribute.max[2]) / 2
    const back: number[] = []
    for (let i = 0; i < attribute.count; i++) {
        const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (attribute.byteOffset ?? 0) + i * (view.byteStride ?? 12)
        if (bytes.readFloatLE(offset + 4) < attribute.max[1] * .95) continue
        const point = new Vector3(bytes.readFloatLE(offset) - (attribute.min[0] + attribute.max[0]) / 2,
            0, bytes.readFloatLE(offset + 8) - centerZ)
        point.applyAxisAngle(new Vector3(0, 1, 0), def.rotationOffset?.[1] ?? 0)
        back.push(point.z)
    }
    expect(back.length).toBeGreaterThan(0)
    expect(Math.min(...back)).toBeGreaterThan(0)
})

test('surface attachments follow the host clockwise plan rotation', () => {
    const fp = { furniture: [{ id: 'desk', type: 'desk', x: 4, z: 3, rotation: Math.PI / 2, scale: 1 }], rooms: [], roomHeight: 2.7 } as unknown as FloorPlanState
    const anchor = resolveIndoorAnchor({ kind: 'surface', targetId: 'desk', offsetX: .4, offsetZ: 0 }, fp)!
    expect(anchor.x).toBeCloseTo(4)
    expect(anchor.z).toBeCloseTo(3.4)
})
