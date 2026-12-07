import * as T from 'three'
import { staticFurnitureTemplate } from './static-furniture-template'
import { REFERENCE_FURNITURE } from './reference-furniture-info'
export { REFERENCE_FURNITURE } from './reference-furniture-info'

// Authored in local metres, facing -Z, with the floor at Y=0.
const cache = new Map<string, T.Object3D>()
const finishes = {
    wood: ['#b29a78', .64, 0], upholstery: ['#656b5c', .94, 0], metal: ['#383a35', .32, .75],
    stone: ['#eee9df', .3, .04], ceramic: ['#f3f0e9', .19, .02], cabinet: ['#858b79', .58, 0],
    seam: ['#45493e', .85, 0], pillow: ['#c2b49b', .95, 0], seat: ['#c2b49b', .95, 0], brass: ['#a39570', .28, .72],
    basin: ['#d7d4cb', .25, .03], black: ['#202726', .22, .18], book: ['#d0c5ad', .8, 0],
} as const
type Finish = keyof typeof finishes

function rounded(w: number, h: number, d: number, radius = .025) {
    const r = Math.min(radius, w / 3, h / 3, d / 3)
    const shape = new T.Shape()
    shape.moveTo(-w / 2 + r, -h / 2)
    shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
    shape.lineTo(w / 2, h / 2 - r); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
    shape.lineTo(-w / 2 + r, h / 2); shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
    shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
    const geometry = new T.ExtrudeGeometry(shape, { depth: d - 2 * r, bevelEnabled: true,
        bevelSize: r, bevelThickness: r, bevelSegments: 3, steps: 1, curveSegments: 5 })
    geometry.translate(0, 0, -d / 2 + r)
    return geometry
}

export function referenceFurnitureTemplate(type: string): T.Object3D {
    const cached = cache.get(type)
    if (cached) return cached
    if (!REFERENCE_FURNITURE.has(type)) throw new Error(`Unsupported reference furniture: ${type}`)
    const root = new T.Group()
    const materials = new Map<Finish, T.MeshStandardMaterial>()
    function material(finish: Finish) {
        if (!materials.has(finish)) {
            const [color, roughness, metalness] = finishes[finish]
            const mat = new T.MeshStandardMaterial({ color, roughness, metalness })
            mat.name = finish
            mat.userData.furnitureSurface = finish === 'cabinet' ? 'wood' : finish === 'seat' ? 'upholstery' : ['wood', 'upholstery', 'metal'].includes(finish) ? finish : undefined
            materials.set(finish, mat)
        }
        return materials.get(finish)!
    }
    function part(geometry: T.BufferGeometry, x: number, y: number, z: number, finish: Finish) {
        const mesh = new T.Mesh(geometry, material(finish))
        mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true
        root.add(mesh); return mesh
    }
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish, r = .018) =>
        part(rounded(w, h, d, r), x, y, z, finish)
    const cylinder = (x: number, y: number, z: number, radius: number, h: number, finish: Finish, top = radius) =>
        part(new T.CylinderGeometry(top, radius, h, 24), x, y, z, finish)
    function legs(w: number, d: number, h: number, finish: Finish = 'metal', radius = .018) {
        for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) cylinder(x, h / 2, z, radius, h, finish, radius * .8)
    }
    function faucet(x: number, y: number, z: number) {
        cylinder(x, y + .12, z, .013, .24, 'metal')
        const spout = cylinder(x, y + .24, z + .065, .012, .13, 'metal'); spout.rotation.x = Math.PI / 2
        cylinder(x, y + .22, z + .13, .012, .04, 'metal')
    }
    if (['sofa', 'single_sofa', 'lounge_recliner'].includes(type)) {
        const w = type === 'sofa' ? 2.1 : .88, n = type === 'sofa' ? 3 : 1
        legs(w - .18, .65, .17, 'wood', .025)
        box(0, .26, 0, w, .22, .84, 'upholstery', .055)
        box(0, .61, -.33, w, .49, .18, 'upholstery', .06)
        for (const x of [-w / 2 + .065, w / 2 - .065]) box(x, .47, .02, .13, .43, .84, 'upholstery', .048)
        const cw = (w - .29) / n
        for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * cw
            box(x, .43, .06, cw - .014, .16, .64, 'upholstery', .048)
            const cushion = box(x, .65, -.2, cw - .018, .36, .18, 'upholstery', .06); cushion.rotation.x = -.09
        }
        const pillow = box(-w / 2 + .25, .64, .03, .28, .29, .105, 'pillow', .045); pillow.rotation.z = -.2; pillow.rotation.x = -.23
    } else if (type === 'desk_chair') {
        cylinder(0, .23, 0, .035, .38, 'metal')
        for (let i = 0; i < 5; i++) {
            const a = i * Math.PI * 2 / 5
            const spoke = box(Math.sin(a) * .13, .065, Math.cos(a) * .13, .025, .025, .28, 'metal', .006)
            spoke.rotation.y = a
            cylinder(Math.sin(a) * .255, .035, Math.cos(a) * .255, .032, .04, 'black')
        }
        box(0, .46, 0, .49, .10, .46, 'black', .04)
        box(0, .72, -.20, .46, .43, .07, 'black', .045)
        for (const x of [-.27, .27]) {
            box(x, .55, 0, .025, .22, .025, 'metal', .005)
            box(x, .66, .015, .055, .035, .28, 'black', .015)
        }
    } else if (type === 'cabinet_bed') {
        legs(.85, .36, .14, 'metal')
        box(0, .40, 0, 1.1, .53, .49, 'wood')
        box(0, .68, 0, 1.13, .035, .51, 'wood')
        for (const x of [-.275, .275]) {
            box(x, .40, .25, .535, .5, .02, 'wood', .006)
            box(x, .58, .269, .20, .009, .015, 'brass', .003)
        }
    } else if (type === 'chair') {
        legs(.43, .4, .45, 'wood', .019)
        box(0, .45, 0, .5, .065, .48, 'seat', .03)
        for (const x of [-.23, .23]) cylinder(x, .64, -.21, .018, .4, 'wood')
        box(0, .77, -.21, .5, .12, .055, 'wood', .025)
    } else if (type === 'stool_bar') {
        legs(.29, .29, .72, 'metal', .012)
        cylinder(0, .75, 0, .205, .055, 'wood')
        const ring = part(new T.TorusGeometry(.18, .009, 8, 32), 0, .27, 0, 'metal'); ring.rotation.x = Math.PI / 2
    } else if (['desk_chair', 'cabinet_bed', 'desk', 'coffee_table', 'side_table', 'dining_table'].includes(type)) {
        const desk = type === 'desk', dining = type === 'dining_table', side = type === 'side_table'
        const h = side ? .54 : dining || desk ? .75 : .4
        if (dining || side) {
            cylinder(0, h - .025, 0, dining ? .75 : .26, .05, 'wood')
            cylinder(0, (h - .05) / 2, 0, dining ? .1 : .045, h - .05, 'wood', dining ? .15 : .045)
            cylinder(0, .03, 0, dining ? .33 : .19, .06, 'wood')
        } else {
            const w = desk ? 1.4 : 1.1, d = desk ? .7 : .58
            box(0, h - .025, 0, w, .05, d, 'wood', .025)
            legs(w - .12, d - .12, h - .05, desk ? 'metal' : 'wood')
            if (!desk) {
                box(0, .12, 0, w - .08, .022, d - .08, 'wood')
                box(-.18, h + .025, .03, .24, .035, .18, 'book')
                cylinder(.26, h + .014, -.02, .065, .022, 'ceramic')
            }
        }
    } else if (type === 'bookcase') {
        for (const x of [-.43, .43]) box(x, .94, 0, .04, 1.88, .34, 'wood')
        box(0, .94, -.16, .84, 1.88, .025, 'wood')
        for (let i = 0; i < 6; i++) {
            const y = .06 + i * .36
            box(0, y, 0, .86, .035, .34, 'wood')
            if (i < 5) for (let j = 0; j < 7; j++) {
                const height = .17 + ((j * 7 + i * 3) % 5) * .023
                box(-.34 + j * .078, y + .025 + height / 2, -.02, .044, height, .19, j % 3 === 0 ? 'cabinet' : j % 3 === 1 ? 'book' : 'pillow', .003)
            }
        }
    } else if (type === 'bathtub') {
        const shape = new T.Shape(); shape.absellipse(0, 0, .82, .36, 0, Math.PI * 2, false, 0)
        const hole = new T.Path(); hole.absellipse(0, 0, .73, .275, 0, Math.PI * 2, true, 0); shape.holes.push(hole)
        const rim = new T.ExtrudeGeometry(shape, { depth: .46, steps: 1, bevelEnabled: true, bevelThickness: .025, bevelSize: .025, bevelSegments: 3, curveSegments: 40 })
        rim.rotateX(-Math.PI / 2); part(rim, 0, .08, 0, 'ceramic')
        const base = cylinder(0, .08, 0, 1, .08, 'basin'); base.scale.set(.78, 1, .32)
        const drain = cylinder(.48, .128, 0, .025, .006, 'metal')
        drain.name = 'Drain'
        faucet(.32, .48, -.29)
        box(-.32, .57, .21, .32, .025, .32, 'pillow', .008)
        box(-.32, .43, .365, .32, .28, .02, 'pillow', .008)
    } else if (type === 'toilet') {
        const foot = cylinder(0, .14, 0, 1, .28, 'ceramic'); foot.scale.set(.14, 1, .22)
        const bowl = part(new T.SphereGeometry(1, 32, 20), 0, .29, .035, 'ceramic'); bowl.scale.set(.205, .16, .28)
        const lid = cylinder(0, .425, .045, 1, .04, 'ceramic'); lid.scale.set(.205, 1, .275)
        box(0, .55, -.225, .36, .42, .15, 'ceramic', .035)
        cylinder(.08, .768, -.225, .023, .006, 'metal')
    } else if (type === 'commode') {
        box(0, .42, 0, .78, .48, .44, 'wood')
        for (const y of [.3, .51]) {
            box(0, y, .23, .75, .19, .024, 'wood')
            box(0, y + .04, .25, .34, .009, .018, 'metal', .003)
        }
        box(0, .685, 0, .82, .05, .48, 'stone')
        const bowl = cylinder(0, .75, .015, .155, .09, 'ceramic', .19)
        bowl.name = 'Vessel basin'
        cylinder(0, .798, .015, .16, .008, 'basin')
        faucet(.24, .71, -.12)
    } else {
        const upper = type === 'kitchen_cabinet_wall', island = type === 'kitchen_island'
        const w = island ? 1.8 : type === 'kitchen_stove' ? .65 : 1.0, h = upper ? .72 : .9, d = upper ? .34 : island ? .85 : .62
        box(0, h / 2, 0, w - .025, h - .04, d - .02, upper ? 'stone' : 'cabinet')
        if (!upper) box(0, .045, .005, w - .07, .09, d - .06, 'seam')
        const n = island ? 3 : 2
        for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * w / n
            box(x, h / 2 + .025, d / 2, w / n - .012, h - .11, .025, upper ? 'stone' : 'cabinet', .005)
            box(x + w / n * .31, h * .7, d / 2 + .025, .012, .13, .018, 'brass', .003)
        }
        if (!upper) box(0, h + .014, 0, w + .045, .04, d + (island ? .15 : .035), 'stone', .012)
        if (type === 'kitchen_stove') {
            box(0, h + .042, 0, .57, .018, .51, 'black', .012)
            for (const x of [-.15, .15]) for (const z of [-.13, .13]) {
                const ring = part(new T.TorusGeometry(.075, .004, 8, 24), x, h + .054, z, 'metal'); ring.rotation.x = Math.PI / 2
            }
            box(0, .46, d / 2 + .016, .55, .39, .018, 'black')
            box(0, .7, d / 2 + .04, .42, .025, .035, 'metal')
        }
        if (type === 'kitchen_sink') {
            box(0, h + .04, 0, .57, .015, .43, 'metal', .03)
            box(0, h + .05, 0, .49, .01, .35, 'basin', .035)
            cylinder(0, h + .059, 0, .025, .004, 'metal')
            faucet(.31, h + .04, -.19)
        }
    }
    // Normalize every asset to its measured bounds; the renderer fits the existing footprint.
    const bounds = new T.Box3().setFromObject(root), center = bounds.getCenter(new T.Vector3())
    for (const child of root.children) child.position.sub(new T.Vector3(center.x, bounds.min.y, center.z))
    root.rotation.y = Math.PI
    const template = staticFurnitureTemplate(root)
    cache.set(type, template)
    return template
}
