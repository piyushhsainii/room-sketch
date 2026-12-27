import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import * as T from 'three'
import { bathShell, bathTowel } from './bath-shell'
import { staticFurnitureTemplate } from './static-furniture-template'
import { REFERENCE_FURNITURE } from './reference-furniture-info'
export { REFERENCE_FURNITURE } from './reference-furniture-info'

// Authored in local metres, facing -Z, with the floor at Y=0.
const cache = new Map<string, T.Object3D>()
const finishes = {
    clay: ['#ad573d', .85, 0], linen: ['#eee4d2', .9, 0], leaf: ['#456340', .6, 0],
    glass: ['#a9ced3', .12, .1], mirror: ['#ccd8d9', .06, .88], steel: ['#a8a8a3', .32, .58],
    wood: ['#b29a78', .64, 0], upholstery: ['#656b5c', .94, 0], metal: ['#383a35', .32, .75],
    stone: ['#eee9df', .3, .04], ceramic: ['#f3f0e9', .17, 0], cabinet: ['#858b79', .58, 0],
    seam: ['#45493e', .85, 0], pillow: ['#c2b49b', .95, 0], seat: ['#c2b49b', .95, 0], brass: ['#d3ad6a', .24, 1],
    basin: ['#e4e0d9', .22, 0], black: ['#202726', .22, .18], book: ['#d0c5ad', .8, 0],
} as const
type Finish = keyof typeof finishes

function rounded(w: number, h: number, d: number, radius: number) {
    return radius <= .005 ? new T.BoxGeometry(w, h, d) :
        new RoundedBoxGeometry(w, h, d, radius > .04 ? 3 : 1, radius)
}

// Follow the ceramic from the contact patch over the rolled lip to the drain.
// A single surface replaces the two flat caps, so the bowl can catch light inside.
function vesselBasin() {
    const profile = [
        [0, 0], [.115, 0], [.135, .003], [.15, .012], [.17, .035],
        [.187, .071], [.19, .083], [.188, .09], [.183, .092],
        [.178, .089], [.175, .077], [.159, .042], [.139, .022],
        [.117, .015], [.024, .011], [0, .011],
    ]
    return new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 40)
}

// Both the silvered mesh and its live planar reflection use this outline.
function mirrorArch(inset = 0) {
    const r = .5 - inset
    const shape = new T.Shape()
    shape.moveTo(-r, -r)
    shape.lineTo(r, -r)
    shape.lineTo(r, 0)
    shape.absarc(0, 0, r, 0, Math.PI, false)
    shape.closePath()
    return shape
}

export function referenceFurnitureTemplate(type: string, wallMounted = false): T.Object3D {
    const key = type === 'mirror' && wallMounted ? 'mirror:mounted' : type
    const cached = cache.get(key)
    if (cached) return cached
    if (!REFERENCE_FURNITURE.has(type)) throw new Error(`Unsupported reference furniture: ${type}`)
    const root = new T.Group()
    const materials = new Map<Finish, T.MeshStandardMaterial>()
    function material(finish: Finish) {
        if (!materials.has(finish)) {
            const [color, roughness, metalness] = finishes[finish]
            const mat = new T.MeshStandardMaterial({ color, roughness, metalness })
            mat.name = finish
            if (finish === 'glass') Object.assign(mat, { transparent: true, opacity: .22, depthWrite: false })
            mat.userData.furnitureSurface = finish === 'cabinet' ? 'wood' : finish === 'seat' ? 'upholstery' : ['wood', 'upholstery', 'metal'].includes(finish) ? finish : undefined
            materials.set(finish, mat)
        }
        return materials.get(finish)!
    }
    function part(geometry: T.BufferGeometry, x: number, y: number, z: number, finish: Finish) {
        const mesh = new T.Mesh(geometry.index ? geometry.toNonIndexed() : geometry, material(finish))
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
        cylinder(x, y + .004, z, .026, .008, 'metal', .023)
        cylinder(x, y + .12, z, .013, .24, 'metal')
        const spout = cylinder(x, y + .24, z + .065, .012, .13, 'metal'); spout.rotation.x = Math.PI / 2
        cylinder(x, y + .22, z + .13, .012, .04, 'metal')
    }
    const sides = [-1, 1]
    function disc(x: number, y: number, z: number, r: number, depth: number, finish: Finish) {
        cylinder(x, y, z, r, depth, finish).rotation.x = Math.PI / 2
    }
    if (type.startsWith('bed_')) {
        const bunk = type === 'bed_bunk', single = bunk || type === 'bed_single'
        const low = type === 'bed_platform', w = single ? .96 : 1.8
        const accent = type === 'bed_double' || low ? 'upholstery' : 'clay'
        const level = low ? .17 : .33
        if (bunk || type === 'bed_canopy') {
            const top = bunk ? 1.83 : 2.15
            for (const x of sides) for (const z of sides)
                box(x*w/2, top/2, z*1.02, .065, top, .065, 'wood', .007)
            for (const z of sides) box(0, top-.035, z*1.02, w, .07, .05, 'wood')
            for (const x of sides) box(x*w/2, top-.035, 0, .05, .07, 2.04, 'wood')
            if (bunk) {
                for (const x of [.06,.45]) box(x,.81,1.07,.052,1.62,.055,'wood')
                for (let i=1;i<=5;i++) box(.255,i*.268,1.07,.39,.047,.055,'wood')
                for (const x of sides) box(x*w/2,1.65,0,.045,.08,2,'wood')
            }
        } else box(0,level/2,0,w-.18,level,1.87,'seam')
        if (!bunk) {
            const count = single ? 5 : 9
            box(0,level+.28,-1.04,w+.06,.67,.08,'wood')
            for (let i=0;i<count;i++) box((i-(count-1)/2)*w/count,level+.36,-.985,w/count-.006,.57,.1,'seat',.04)
        }
        for (const y of bunk ? [level,1.36] : [level]) {
            box(0,y-.075,0,w+(low ? .19:.04),.15,low?2.22:2.07,'wood')
            box(0,y+.093,0,w-.04,.186,1.97,'linen',.06)
            box(0,y+.209,.27,w-.01,.092,1.48,'linen',.045)
            box(0,y+.26,-.37,w,.06,.21,'pillow',.03)
            box(0,y+.27,.67,w+.014,.04,.44,accent)
            for (const z of [.49,.85]) box(0,y+.292,z,w,.006,.012,'pillow',.002)
            for (const side of single ? [0] : sides) {
                const x = side*w*.235
                box(x,y+.29,-.711,.68,.19,.41,'linen',.09).rotation.x=.22
                box(x,y+.36,-.495,.36,.22,.17,accent,.08).rotation.x=-.28
            }
        }
    } else if (type === 'sofa_daybed' || type === 'bench') {
        const day = type === 'sofa_daybed', w = day ? 2 : 1.36, d = day ? .86 : .44
        legs(w-.18,d-.12,.32,'wood',.033)
        box(0,.31,0,w,.09,d,'wood')
        box(0,.42,0,w-.02,.145,d,'seat',.064)
        if (day) for (const side of sides) {
            disc(.87*side,.60,0,.114,.82,'upholstery')
            disc(.87*side,.60,.41,.03,.012,'brass')
        } else for(let i=-2;i<=2;i++) box(0,.12,i*.08,w-.13,.032,.061,'wood')
    } else if (['sofa', 'single_sofa', 'lounge_recliner','sofa_l','sofa_loveseat'].includes(type)) {
        const corner = type === 'sofa_l', love = type === 'sofa_loveseat', reclined = type === 'lounge_recliner'
        const w = corner ? 2.6 : love ? 1.55 : type === 'sofa' ? 2.1 : .88, n = love ? 2 : w>2 ? 3 : 1
        const fabric = love || corner ? 'seat' : 'upholstery'
        legs(w-.18,.65,.155,'wood',.03)
        box(0,.147,0,w-.09,.05,.79,'wood')
        box(0,.25,0,w,.18,.84,fabric,.055)
        box(0,.56,-.33,w,.55,.18,fabric,.06)
        for (const side of sides) box(side*(w/2-.073),.475,.02,.146,.43,.84,fabric,.066)
        const cw = (w-.3)/n
        for (let i=0;i<n;i++) {
            const x = (i-(n-1)/2)*cw, extra = corner && !i ? .76 : 0
            if (extra) {
                box(x,.25,.78,cw,.18,.79,fabric,.04)
                for (const side of sides) cylinder(x+side*.3,.082,1.09,.03,.164,'wood')
            }
            box(x,.422,.074+extra/2,cw-.009,.18,.692+extra,fabric,.069)
            box(x,.425,.42+extra,cw-.08,.006,.006,'pillow',.002)
            box(x,.685,-.182,cw-.012,.423,.215,fabric,.09).rotation.x = reclined ? -.39 : -.14
        }
        if (reclined) {
            box(0,.31,.51,.57,.145,.34,'seat',.06).rotation.x=.52
            box(0,.86,-.23,.54,.19,.19,'seat',.08)
        } else for (const side of n===1 ? [-1] : sides) {
            const pillow = box(side*(w/2-.327),.65,.059,.34,.345,.172,side===1?'clay':'linen',.084)
            pillow.rotation.set(-.31,-side*.32,side*.18)
        }
    } else if (type === 'desk_chair') {
        cylinder(0, .23, 0, .035, .38, 'metal')
        for (let i = 0; i < 5; i++) {
            const a = i * Math.PI * 2 / 5
            const spoke = box(Math.sin(a) * .13, .065, Math.cos(a) * .13, .025, .025, .28, 'metal', .006)
            spoke.rotation.y = a
            cylinder(Math.sin(a) * .255, .035, Math.cos(a) * .255, .032, .04, 'black')
        }
        box(0, .46, 0, .49, .10, .46, 'black', .04)
        box(0,.607,-.143,.397,.13,.085,'seat',.04)
        box(0, .72, -.20, .46, .43, .07, 'black', .045)
        for (const x of [-.27, .27]) {
            box(x, .55, 0, .025, .22, .025, 'metal', .005)
            box(x, .66, .015, .055, .035, .28, 'black', .015)
        }
    } else if (type === 'cabinet_tall' || type === 'cabinet_fluted') {
        const tall = type === 'cabinet_tall', w = tall ? .96 : 1.68, h = tall ? 2 : .74
        const n = tall ? 2 : 4, bottom = tall ? .51 : .15
        legs(w-.15,.34,.16,'metal',.02)
        box(0,(h+.14)/2,0,w,h-.14,.43,'wood')
        box(0,h+.02,0,w+.04,.04,.5,'stone')
        for (let i=0;i<n;i++) {
            const x = (i-(n-1)/2)*w/n
            box(x,(h+bottom)/2,.224,w/n-.012,h-bottom-.015,.026,'wood')
            if (tall) for (const side of sides) {
                box(x+side*.197,1.25,.245,.035,1.45,.025,'wood')
                box(x,1.25+side*.7,.245,.39,.05,.025,'wood')
            } else for (let j=-6;j<=6;j++) cylinder(x+j*.03,.445,.236,.013,.56,'wood')
            box(x+(i%2?-1:1)*.148,(h+bottom)/2,.266,.014,tall ? .31:.14,.033,'brass')
        }
        if (tall) for (const y of [.24,.42]) {
            box(0,y,.224,w-.02,.17,.03,'wood')
            box(0,y,.25,.22,.012,.03,'brass')
        }
    } else if (type === 'dressing_table' || type === 'mirror') {
        if (type === 'mirror' && wallMounted) {
            // A raised metal lip around a recessed silver plane. The back
            // closes the frame when viewed through a cutaway wall.
            const rim = mirrorArch(.003)
            rim.holes.push(mirrorArch(.019))
            part(new T.ExtrudeGeometry(rim, {
                depth: .075, bevelThickness: .004, bevelSize: .003, bevelSegments: 2, curveSegments: 24,
            }), 0, 0, 0, 'metal')
            part(new T.ShapeGeometry(mirrorArch(.003), 24).rotateY(Math.PI), 0, 0, 0, 'metal')
            const face = part(new T.ShapeGeometry(mirrorArch(), 24), 0, 0, .064, 'mirror')
            face.scale.set(.964, .964, 1)
            face.userData.archedMirror = true
        } else if (type === 'mirror') {
            box(0,.91,0,.67,1.76,.055,'wood').rotation.x=-.09
            box(0,.91,.032,.608,1.69,.018,'mirror').rotation.x=-.09
            for (const x of sides) box(x*.24,.62,-.208,.04,1.31,.05,'wood').rotation.x=.29
        } else {
            legs(.95,.39,.64,'wood',.028)
            box(0,.715,0,1.12,.17,.52,'wood')
            for (const x of sides) {
                box(x*.277,.715,.266,.54,.14,.023,'cabinet')
                disc(x*.277,.715,.29,.021,.028,'brass')
            }
            cylinder(0,.991,-.19,.02,.4,'brass')
            disc(0,1.177,-.16,.346,.046,'brass')
            disc(0,1.177,-.134,.323,.012,'mirror')
        }
    } else if (type === 'coat_rack') {
        cylinder(0,.024,0,.31,.048,'metal',.26)
        cylinder(0,.908,0,.041,1.81,'wood',.027)
        for (let i=0;i<7;i++) {
            const a = i*2.4, y = 1.12+i*.09
            const arm = cylinder(.13*Math.sin(a),y,.13*Math.cos(a),.017,.31,'wood')
            arm.rotation.set(1.03,a,0,'YXZ')
            part(new T.SphereGeometry(.034,12,8),.26*Math.sin(a),y+.08,.26*Math.cos(a),'brass')
        }
    } else if (type === 'plant') {
        cylinder(0,.18,0,.155,.36,'ceramic',.221)
        cylinder(0,.35,0,.227,.046,'ceramic')
        cylinder(0,.374,0,.207,.012,'seam')
        for (let i=0;i<17;i++) {
            const a=i*2.4, y=.51+i*.044, reach=.285-i*.011
            const stem = cylinder(reach*.5*Math.sin(a),(.36+y)/2,reach*.5*Math.cos(a),.006,Math.hypot(y-.36,reach),'leaf')
            stem.rotation.set(Math.atan2(reach,y-.36),a,0,'YXZ')
            const leaf = part(new T.SphereGeometry(1,16,10),(reach+.08)*Math.sin(a),y+.063,(reach+.08)*Math.cos(a),i%3?'leaf':'upholstery')
            leaf.scale.set(.096,.208,.025)
            leaf.rotation.set(1.37-i*.062,a,.2,'YXZ')
        }
    } else if (type === 'ceiling_fan') {
        cylinder(0,.28,0,.025,.32,'metal')
        cylinder(0,.43,0,.105,.06,'metal',.125)
        cylinder(0,.13,0,.127,.124,'metal')
        cylinder(0,.057,0,.092,.038,'ceramic',.115)
        for (let i=0;i<5;i++) {
            const a=i*Math.PI*.4
            box(.375*Math.sin(a),.127,.375*Math.cos(a),.147,.034,.55,'wood').rotation.set(0,a,.14,'YXZ')
        }
    } else if (type === 'shower') {
        box(0,.05,0,.95,.1,.95,'stone')
        cylinder(0,.103,0,.058,.006,'metal')
        for (const side of sides) {
            for (const z of sides) box(side*.45,1.05,z*.45,.024,2,.024,'metal')
            box(side*.45,2.04,0,.025,.029,.9,'metal')
            box(side*.45,1.06,0,.012,1.93,.88,'glass')
            box(0,2.04,side*.45,.9,.03,.025,'metal')
        }
        box(0,1.06,.45,.88,1.93,.012,'glass')
        box(.31,1.04,.477,.023,.32,.046,'brass')
        cylinder(0,1.45,-.407,.016,.99,'metal')
        box(0,1.94,-.25,.032,.03,.34,'metal')
        cylinder(0,1.913,-.1,.143,.039,'steel')
        disc(0,1,-.4,.084,.045,'metal')
    } else if (type === 'kitchen_fridge' || type === 'kitchen_dishwasher') {
        const fridge = type === 'kitchen_fridge', w = fridge ? .91 : .6, h = fridge ? 1.9 : .86
        // Keep the casing clear of the body's top, bottom and back planes.
        // Coincident surfaces caused depth fighting when viewed from above.
        box(0,h/2,0,w,h,.59,'metal')
        box(0,h/2,-.022,w+.005,h-.008,.54,'steel')
        if (fridge) for (const side of sides) {
            box(side*.227,1.22,.30,.447,1.34,.07,'steel')
            box(side*.051,1.19,.361,.023,.65,.065,'metal')
        }
        const y = fridge ? .3 : .44
        box(0,y,.303,w-.012,2*y-.075,.068,'steel')
        if (!fridge) {
            box(0,.75,.34,.56,.085,.01,'black')
            for (let i=0;i<5;i++) disc(.08+i*.035,.75,.346,.009,.006,'ceramic')
        } else box(-.24,1.275,.337,.212,.31,.019,'black')
        box(0,2*y-.18,.36,w*.72,.028,.055,'metal')
    } else if (type === 'cabinet_bed') {
        legs(.85, .36, .14, 'metal')
        box(0, .40, 0, 1.1, .53, .49, 'wood')
        box(0,.66,0,1.11,.014,.5,'brass')
        box(0, .68, 0, 1.13, .035, .51, 'wood')
        for (const x of [-.275, .275]) {
            box(x, .40, .25, .535, .5, .02, 'wood', .006)
            box(x, .58, .269, .20, .009, .015, 'brass', .003)
        }
    } else if (type === 'chair') {
        legs(.43, .4, .45, 'wood', .019)
        box(0, .45, 0, .5, .065, .48, 'seat', .03)
        for (const x of [-.23, .23]) cylinder(x, .64, -.21, .018, .4, 'wood')
        box(0, .743, -.21, .5, .2, .083, 'seat', .041).rotation.x=-.12
    } else if (type === 'stool_bar') {
        legs(.29, .29, .72, 'metal', .012)
        cylinder(0, .75, 0, .205, .055, 'wood')
        cylinder(0,.809,0,.195,.065,'seat',.187)
        cylinder(0,.781,0,.196,.008,'brass')
        const ring = part(new T.TorusGeometry(.206, .009, 8, 32), 0, .27, 0, 'metal'); ring.rotation.x = Math.PI / 2
    } else if (['desk', 'coffee_table', 'side_table', 'dining_table'].includes(type)) {
        const desk = type === 'desk', dining = type === 'dining_table', side = type === 'side_table'
        const h = side ? .54 : dining || desk ? .75 : .4
        if (dining || side) {
            cylinder(0, h - .025, 0, dining ? .75 : .26, .05, 'wood')
            cylinder(0, (h - .05) / 2, 0, dining ? .1 : .045, h - .05, 'wood', dining ? .15 : .045)
            cylinder(0,h-.063,0,dining ? .36:.19,.026,'brass')
            if (dining) for (const x of sides) for (const z of sides) {
                box(x*.34,h+.005,z*.34,.362,.01,.285,'pillow').rotation.y=x*z*.785
                for (const side of sides)
                    box(x*.34+side*.099,h+.014,z*.34-side*x*z*.099,.013,.007,.196,'metal',.003).rotation.y=x*z*.785
                cylinder(x*.34,h+.018,z*.34,.099,.022,'ceramic',.114)
                cylinder(x*.34,h+.03,z*.34,.09,.004,'basin')
            }
            cylinder(0, .03, 0, dining ? .33 : .19, .06, 'wood')
        } else {
            const w = desk ? 1.4 : 1.1, d = desk ? .7 : .58
            box(0, h - .025, 0, w, .05, d, 'wood', .025)
            legs(w - .12, d - .12, h - .05, desk ? 'metal' : 'wood')
            if (desk) {
                box(.38,.64,0,.47,.125,.57,'wood')
                box(.38,.64,.293,.445,.106,.024,'cabinet')
                box(.38,.64,.316,.17,.012,.036,'brass')
            } else {
                box(0, .12, 0, w - .08, .022, d - .08, 'wood')
                box(-.18, h + .025, .03, .24, .035, .18, 'book')
                cylinder(.26, h + .014, -.02, .065, .022, 'ceramic')
            }
        }
    } else if (type === 'bookcase') {
        for (const x of [-.43, .43]) box(x, .94, 0, .04, 1.88, .34, 'wood')
        box(0, .94, -.16, .84, 1.88, .025, 'wood')
        box(0,.028,0,.85,.056,.29,'seam')
        for (let i = 0; i < 6; i++) {
            const y = .06 + i * .36
            box(0, y, 0, .86, .035, .34, 'wood')
            if (i < 5) for (let j = 0; j < 7; j++) {
                const height = .17 + ((j * 7 + i * 3) % 5) * .023
                box(-.34 + j * .078, y + .025 + height / 2, -.02, .044, height, .19, j % 3 === 0 ? 'cabinet' : j % 3 === 1 ? 'book' : 'pillow', .003)
            }
        }
    } else if (type === 'bathtub') {
        part(bathShell(), 0, 0, 0, 'ceramic')
        const drain = cylinder(.48, .122, 0, .025, .006, 'metal')
        drain.name = 'Drain'
        for (const x of [.24,.4]) {
            cylinder(x,.573,-.33,.024,.01,'metal',.022)
            cylinder(x,.592,-.33,.014,.038,'metal')
            cylinder(x,.612,-.33,.005,.065,'metal').rotation.z=Math.PI/2
        }
        // Continuous curved brass spout, with separate collars at each end.
        cylinder(.32,.573,-.33,.026,.012,'metal',.021)
        const bend = new T.CatmullRomCurve3([
            [0,-.33],[.064,-.33],[.104,-.319],[.115,-.29],
            [.115,-.21],[.108,-.185],[.085,-.18],
        ].map(([y,z]) => new T.Vector3(0,y,z)))
        const spout = new T.TubeGeometry(bend, 24, .012, 12)
        spout.computeBoundingBox()
        // Keep the authored top elevation used by surface placement.
        part(spout, .32, .692 - spout.boundingBox!.max.y, 0, 'metal')
        cylinder(.32,.645,-.18,.014,.015,'metal')
        part(bathTowel(),0,0,0,'pillow').material.side = T.DoubleSide
        // Slatted bridge seated on the two flat lips, clear of the towel
        // and mixer. The candle and tray stay below the faucet elevation.
        for (let i=-1; i<=1; i++) box(.035+i*.066,.577,0,.062,.024,.76,'wood',.007)
        for (const z of [-.337,.337]) box(.035,.595,z,.194,.012,.018,'wood')
        cylinder(.035,.626,.206,.038,.074,'stone')
        cylinder(.035,.664,.206,.032,.003,'ceramic')
        cylinder(.035,.67,.206,.0015,.01,'metal')
        box(.035,.599,-.18,.116,.02,.166,'stone',.008)
        box(.035,.624,-.18,.072,.03,.105,'ceramic',.014)
    } else if (type === 'toilet') {
        const foot = cylinder(0, .14, 0, 1, .28, 'ceramic'); foot.scale.set(.14, 1, .22)
        const bowl = part(new T.SphereGeometry(1, 32, 20), 0, .29, .035, 'ceramic'); bowl.scale.set(.205, .16, .28)
        const lid = cylinder(0, .425, .045, 1, .04, 'ceramic'); lid.scale.set(.205, 1, .275)
        const trim = cylinder(0,.411,.045,1,.012,'basin'); trim.scale.set(.207,1,.277)
        box(0, .55, -.225, .36, .42, .15, 'ceramic', .035)
        cylinder(.08, .768, -.225, .023, .006, 'metal')
    } else if (type === 'commode') {
        box(0, .42, 0, .78, .48, .44, 'wood')
        box(0,.19,0,.73,.04,.4,'metal')
        for (const y of [.3, .51]) {
            box(0, y, .23, .75, .19, .024, 'wood', .006)
            part(new RoundedBoxGeometry(.34, .009, .018, 1, .003), 0, y + .04, .25, 'metal')
        }
        box(0, .685, 0, .82, .05, .48, 'stone')
        const bowl = part(vesselBasin(), 0, .71, .015, 'ceramic')
        bowl.name = 'Vessel basin'
        cylinder(0, .721, .015, .022, .003, 'metal')
        // Matching soap dish on the dry end of the counter.
        box(-.298,.718,.058,.122,.016,.092,'wood',.008)
        box(-.298,.741,.058,.086,.03,.054,'stone',.012)
        // Keep the stem outside the rim and the spout over the cavity.
        faucet(.115, .71, -.17)
    } else {
        const upper = type === 'kitchen_cabinet_wall', island = type === 'kitchen_island'
        const w = island ? 1.8 : type === 'kitchen_stove' ? .65 : 1.0, h = upper ? .72 : .9, d = upper ? .34 : island ? .85 : .62
        box(0, h / 2, 0, w - .025, h - .04, d - .02, upper ? 'stone' : 'cabinet')
        if (!upper) box(0, .045, .005, w - .07, .09, d - .06, 'seam')
        if (island) {
            for (let i=-23;i<=23;i++) box(i*.037,.48,-.431,.027,.79,.03,'wood',.005)
            for (const side of sides) box(side*.895,.45,0,.042,.9,.996,'stone')
            // A shallow fruit dish and a board leave the middle clear for appliances.
            cylinder(-.55,.955,0,.12,.042,'wood',.17)
            for (let i=0;i<5;i++) {
                const a=i*2*Math.PI/5
                part(new T.SphereGeometry(.053,14,10),-.55+.098*Math.sin(a),1.008,.098*Math.cos(a),i%2?'clay':'brass')
            }
            box(.52,.947,.02,.41,.024,.27,'wood')
            for (const x of [.42,.6]) {
                cylinder(x,1.009,.02,.045,.1,'ceramic',.052)
                cylinder(x,1.06,.02,.045,.004,'seam')
                part(new T.TorusGeometry(.03,.006,6,16),x+.052,1.012,.02,'ceramic')
            }
        }
        const n = island ? 3 : 2
        for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * w / n
            // Ease only exposed doors. Repeated flutes and trim stay on the box path.
            box(x, h / 2 + .025, d / 2, w / n - .012, h - .11, .025, upper ? 'stone' : 'cabinet', .006)
            if (type === 'kitchen_stove') continue
            for (const sign of sides) {
                box(x+sign*(w/n/2-.032),h/2+.025,d/2+.015,.036,h-.13,.012,upper?'stone':'cabinet',.003)
                box(x,h/2+.025+sign*(h-.168)/2,d/2+.015,w/n-.074,.036,.012,upper?'stone':'cabinet',.003)
            }
            box(x + (i%2?-1:1)*w / n * .31, upper ? .18:h*.7, d / 2 + .025, .012, .13, .018, 'brass', .003)
        }
        if (!upper) box(0, h + .014, 0, w + .045, .04, d + (island ? .15 : .035), 'stone', .012)
        if (type === 'kitchen_stove') {
            box(0, h + .042, 0, .57, .018, .51, 'black', .012)
            for (const x of [-.15, .15]) for (const z of [-.13, .13]) {
                const ring = part(new T.TorusGeometry(.075, .004, 8, 24), x, h + .054, z, 'metal'); ring.rotation.x = Math.PI / 2
            }
            for (let i=-2;i<=2;i++) disc(i*.106,.79,.346,.027,.036,'metal')
            box(0, .46, d / 2 + .016, .55, .39, .018, 'black')
            box(0, .7, d / 2 + .04, .42, .025, .035, 'metal')
        }
        if (type === 'kitchen_sink') {
            box(0, h + .04, 0, .57, .015, .43, 'metal', .03)
            box(0, h + .05, 0, .49, .01, .35, 'basin', .035)
            for (let i=0;i<4;i++) box(-.43+i*.034,h+.039,0,.016,.009,.35,'steel',.004)
            cylinder(0, h + .059, 0, .025, .004, 'metal')
            faucet(.31, h + .04, -.19)
        }
    }
    // Normalize every asset to its measured bounds; the renderer fits the existing footprint.
    const template = staticFurnitureTemplate(root)
    const bounds = new T.Box3().setFromObject(template), center = bounds.getCenter(new T.Vector3())
    center.y = bounds.min.y
    for (const child of template.children) child.position.sub(center)
    template.rotation.y = Math.PI
    cache.set(key, template)
    return template
}
