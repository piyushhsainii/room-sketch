import { readFileSync } from 'fs'
import { resolve } from 'path'
import { Box3, Matrix4, Quaternion, Vector3 } from 'three'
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

test.each(['sofa', 'single_sofa', 'chair', 'desk_chair', 'lounge_recliner'])('%s model backrest stays behind the floor-plan front edge', type => {
    const def = FURNITURE_MODELS[type]!
    const bytes = readFileSync(resolve(process.cwd(), 'public' + def.url))
    const jsonLength = bytes.readUInt32LE(12)
    const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString())
    const points: Vector3[] = []
    function visit(index: number, parent = new Matrix4()) {
        const node = json.nodes[index]
        const local = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(
            new Vector3().fromArray(node.translation ?? [0, 0, 0]),
            new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
            new Vector3().fromArray(node.scale ?? [1, 1, 1]))
        const world = parent.clone().multiply(local)
        if (node.mesh !== undefined) for (const primitive of json.meshes[node.mesh].primitives) {
            const attribute = json.accessors[primitive.attributes.POSITION]
            const view = json.bufferViews[attribute.bufferView]
            for (let i = 0; i < attribute.count; i++) {
                const offset = 28 + jsonLength + (view.byteOffset ?? 0) + (attribute.byteOffset ?? 0) + i * (view.byteStride ?? 12)
                points.push(new Vector3(bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4), bytes.readFloatLE(offset + 8)).applyMatrix4(world))
            }
        }
        for (const child of node.children ?? []) visit(child, world)
    }
    for (const node of json.scenes[json.scene ?? 0].nodes) visit(node)
    const bounds = new Box3().setFromPoints(points), center = bounds.getCenter(new Vector3())
    const back = points.filter(point => point.y >= bounds.max.y * .95).map(point =>
        point.clone().sub(center).applyAxisAngle(new Vector3(0, 1, 0), def.rotationOffset?.[1] ?? 0).z)
    expect(back.length).toBeGreaterThan(0)
    expect(Math.min(...back)).toBeGreaterThan(0)
})

test('surface attachments follow the host clockwise plan rotation', () => {
    const fp = { furniture: [{ id: 'desk', type: 'desk', x: 4, z: 3, rotation: Math.PI / 2, scale: 1 }], rooms: [], roomHeight: 2.7 } as unknown as FloorPlanState
    const anchor = resolveIndoorAnchor({ kind: 'surface', targetId: 'desk', offsetX: .4, offsetZ: 0 }, fp)!
    expect(anchor.x).toBeCloseTo(4)
    expect(anchor.z).toBeCloseTo(3.4)
})
