import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { CounterDimensions } from './counter-profile'
import { staticFurnitureTemplate } from './static-furniture-template'

/** Nested rounded rectangles follow the underside, softened stone edge and inset
 * bowl in one closed mesh. Normals are analytic to keep the worktop flat. */
export function counterSurface({width, depth, radius, thickness, inset, height}: CounterDimensions, steps = 10) {
    const positions: number[] = [], normals: number[] = [], uv: number[] = [], indices: number[] = []
    const ringSize = 4 * (steps + 1)
    const halfW = width / 2, halfD = depth / 2
    const bowlW = Math.min(.35, width * .30), bowlD = Math.min(.21, depth * .29)
    const bowlR = Math.min(.075, bowlD * .65)
    const bottom = -Math.min(.15, height * .22)
    function ring(w: number, d: number, r: number, y: number, radial: number, vertical: number) {
        const first = positions.length / 3
        for (let side = 0; side < 4; side++) {
            const cx = (side === 0 || side === 3 ? 1 : -1) * (w - r)
            const cz = (side < 2 ? 1 : -1) * (d - r)
            for (let j = 0; j <= steps; j++) {
                const angle = (side + j / steps) * Math.PI / 2
                const nx = Math.cos(angle), nz = Math.sin(angle)
                const x = cx + r * nx, z = cz + r * nz
                const a = positions.length / 3, b = first + (a - first + 1) % ringSize
                positions.push(x, y, z)
                normals.push(nx * radial, vertical, nz * radial)
                uv.push(x, -z)
                if (first) indices.push(a - ringSize, a, b, a - ringSize, b, b - ringSize)
            }
        }
    }
    if (inset) {
        ring(bowlW - .015, bowlD - .015, bowlR - .015, bottom - .015, 0, -1)
        ring(bowlW + .01, bowlD + .01, bowlR + .01, bottom, 1, 0)
        ring(bowlW + .016, bowlD + .016, bowlR + .016, -thickness, 1, 0)
    }
    ring(halfW - .004, halfD - .004, radius - .004, -thickness, 0, -1)
    ring(halfW, halfD, radius, -thickness + .004, 1, 0)
    ring(halfW, halfD, radius, -.004, 1, 0)
    ring(halfW - .0012, halfD - .0012, radius - .0012, -.0012, Math.SQRT1_2, Math.SQRT1_2)
    ring(halfW - .004, halfD - .004, radius - .004, 0, 0, 1)
    if (inset) {
        ring(bowlW + .008, bowlD + .008, bowlR + .008, 0, 0, 1)
        ring(bowlW + .002, bowlD + .002, bowlR + .002, -.002, -Math.SQRT1_2, Math.SQRT1_2)
        ring(bowlW, bowlD, bowlR, -.008, -1, 0)
        ring(bowlW - .009, bowlD - .009, bowlR - .009, bottom + .03, -1, 0)
        ring(bowlW - .018, bowlD - .018, bowlR - .018, bottom + .008, -Math.SQRT1_2, Math.SQRT1_2)
        ring(bowlW - .039, bowlD - .039, bowlR - .039, bottom, 0, 1)
    }
    const last = positions.length / 3 - ringSize
    for (const start of [0, last]) {
        const center = positions.length / 3
        positions.push(0, positions[start * 3 + 1], 0)
        normals.push(0, start ? 1 : -1, 0)
        uv.push(0, 0)
        for (let i = 0; i < ringSize; i++) {
            const a = start + i, b = start + (i + 1) % ringSize
            if (start) indices.push(center, b, a)
            else indices.push(center, a, b)
        }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
}

export function createCounter(spec: CounterDimensions, coarse: boolean) {
    const {width, depth, height, inset, thickness, arched} = spec
    const root = new T.Group()
    const metal = new T.MeshStandardMaterial({ name: 'brass', color:'#d3ad6a', metalness:1, roughness:.24 })
    const wood = new T.MeshStandardMaterial({ name:'wood', color:'#b29a78', roughness:.48 })
    wood.userData.furnitureSurface = 'wood'
    const stone = new T.MeshStandardMaterial({ name:'stone', color:'#eee9df', roughness:.21 })
    function part(geometry: T.BufferGeometry, material: T.MeshStandardMaterial, x: number, y: number, z: number) {
        const mesh = new T.Mesh(geometry, material)
        mesh.position.set(x,y,z)
        mesh.castShadow = mesh.receiveShadow = true
        root.add(mesh)
        return mesh
    }
    const deck = height - (inset ? Math.min(.235, height * .24) : 0)
    const base = deck - thickness
    const toe = Math.min(.072, base * .12)
    const gap = Math.max(.016, spec.radius * .32)
    const front = depth / 2 - gap
    const doorHeight = base - toe, doorWidth = width / 2 - gap - .004
    part(counterSurface(spec, coarse ? 4 : 12), stone, 0, deck, 0)
    part(new T.BoxGeometry(width - 2 * gap, toe, 2 * front - .03), wood, 0, toe / 2, 0)
    part(new T.BoxGeometry(width - 2 * gap, doorHeight, .01), wood, 0, toe + doorHeight / 2, -front + .005)
    for (const side of [-1,1]) {
        part(new T.BoxGeometry(.01, doorHeight, 2 * front - .024), wood,
            side * (width / 2 - gap - .005), toe + doorHeight / 2, -.002)
        const x = side * (doorWidth / 2 + .002)
        part(new RoundedBoxGeometry(doorWidth, doorHeight - .004, .014, 1, .004), wood, x, toe + doorHeight / 2, front - .007)
        const knob = part(new T.CylinderGeometry(.01,.01,.014,16), metal, side * .03, toe + doorHeight * .58, front + .007)
        knob.rotation.x = Math.PI / 2
        if (arched) {
            const radius = Math.min(doorWidth * .41, doorHeight * .32)
            const spring = base - .025 - radius
            const length = spring - toe - .025
            part(new T.TorusGeometry(radius,.003,6,coarse ? 12 : 36, Math.PI), metal, x, spring, front)
            for (const offset of [-radius, radius]) {
                part(new T.CylinderGeometry(.003,.003,length,6), metal, x + offset, spring - length / 2, front)
            }
        }
    }
    if (inset) {
        const z = -Math.min(depth * .40, .265)
        const h = height - deck
        const stem = .011
        part(new T.CylinderGeometry(stem,stem,h,20), metal, 0, deck + h / 2, z)
        const spout = part(new T.CylinderGeometry(stem,stem,-z,20), metal, 0, height - stem, z / 2)
        spout.rotation.x = Math.PI / 2
        part(new T.CylinderGeometry(stem,stem,.03,20), metal, 0, height - .02, 0)
        part(new T.CylinderGeometry(.022,.022,.003,20), metal, 0, deck - Math.min(.15, height * .22) + .001, 0)
    }
    const result = staticFurnitureTemplate(root)
    result.rotation.y = Math.PI
    return result
}

const templates = new Map<string, { model: T.Object3D; users: number }>()

/** Only mounted designs retain geometry. Bound unused entries from interrupted renders. */
export function counterTemplate(spec: CounterDimensions, coarse: boolean) {
    const key = JSON.stringify([spec, coarse])
    let entry = templates.get(key)
    if (!entry) {
        entry = { model: createCounter(spec, coarse), users: 0 }
        templates.set(key, entry)
        if (templates.size > 12) {
            for (const [id, cached] of templates) {
                if (!cached.users && id !== key) templates.delete(id)
            }
        }
    }
    const current = entry
    return {
        model: current.model,
        retain() {
            current.users++
            return () => {
                if (--current.users) return
                queueMicrotask(() => {
                    if (current.users) return
                    if (templates.get(key) === current) templates.delete(key)
                    current.model.traverse(node => {
                        if (node instanceof T.Mesh) {
                            node.geometry.dispose()
                            node.material.dispose()
                        }
                    })
                })
            }
        },
    }
}
