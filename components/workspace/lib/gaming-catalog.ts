import type { Dimensions } from './custom-furniture'

const asset = (label: string, icon: string, size: Dimensions, category = 'gaming') => ({ label, icon, size, category })
export const GAMING_ASSETS = {
    gaming_pc: asset('Gaming PC Tower with RGB Fans', 'Cpu', [.24, .52, .48]),
    gaming_monitor: asset('Gaming Monitor', 'Monitor', [.62, .47, .23]),
    gaming_monitor_dual: asset('Dual Gaming Monitors', 'Monitor', [1.26, .47, .24]),
    gaming_monitor_ultrawide: asset('Ultrawide Gaming Monitor', 'Monitor', [.9, .48, .25]),
    gaming_keyboard: asset('RGB Gaming Keyboard', 'Keyboard', [.45, .028, .16]),
    gaming_desk: asset('Gaming Desk', 'Table', [1.65, .75, .72]),
    gaming_desk_l: asset('L-Shaped Gaming Desk', 'Table', [1.85, .75, 1.25]),
    gaming_chair: asset('Gaming Chair', 'Armchair', [.69, 1.24, .73]),
    gaming_console: asset('Gaming Console and Controller', 'Gamepad2', [.46, .11, .34]),
    gaming_media_wall: asset('TV and Media Wall', 'Tv', [1.8, 1.55, .38]),
    gaming_soundbar: asset('Soundbar', 'Speaker', [.79, .085, .12]),
    gaming_speakers: asset('Stereo Speaker Pair', 'Speaker', [.68, .23, .16]),
    gaming_headphones: asset('Headphones and Stand', 'Headphones', [.19, .28, .16]),
    gaming_bean_bag: asset('Bean Bag', 'Armchair', [.88, .57, .88]),
    gaming_display_ledge: asset('Display Shelf Ledge', 'Library', [1.12, .08, .26]),
    gaming_acoustic_panels: asset('Hexagon Acoustic Wall Panels', 'Hexagon', [1.1, .75, .054]),
    gaming_neon_sign: asset('Neon Wall Sign', 'Zap', [.65, .3, .045]),
    gaming_poster: asset('Poster Frame', 'Image', [.5, .68, .03]),
    gaming_rug_rect: asset('Rectangular Area Rug', 'Square', [2.28, .012, 1.52], 'floor-layer'),
    gaming_rug_round: asset('Round Area Rug', 'Circle', [1.75, .012, 1.75], 'floor-layer'),
    gaming_cable_tray: asset('Desk Cable Tray', 'Cable', [.77, .09, .13]),
    gaming_blind: asset('Roller Window Blind', 'PanelTop', [1.25, .92, .075]),
}

export type GamingAssetId = keyof typeof GAMING_ASSETS
export const isGamingAsset = (id: string): id is GamingAssetId => Object.hasOwn(GAMING_ASSETS, id)
export const isRug = (id: string) => id === 'gaming_rug_rect' || id === 'gaming_rug_round'
export const RUG_FINISHES = {
    'rug-leather': { material: 'leather-008', color: '#644334', label: 'Leather rug finish' },
    'rug-fabric': { material: 'fabric-fine-weave', color: '#726880', label: 'Fabric rug finish' },
    'rug-carpet': { material: 'carpet-plush', color: '#92867D', label: 'Carpet rug finish' },
} as const
export type RugFinish = keyof typeof RUG_FINISHES
export const RUG_TOP_OFFSET = .014

type GamingPart = { shape: 'box' | 'cylinder'; position: Dimensions; size: Dimensions; color: string;
    metalness: number; alpha: number; yaw?: number; pitch?: number; glow?: number; sides?: number }

export function gamingParts(id: GamingAssetId, size: Dimensions, accent = '#9876FF'): GamingPart[] {
    const parts: GamingPart[] = []
    const dark = '#232632', trim = '#394153', black = '#141821', screen = '#344875', cool = '#2BE4E9'
    const add = (position: Dimensions, dimensions: Dimensions, color: string, extra: Partial<GamingPart> = {}) => {
        parts.push({ shape: 'box', position: position.map((n, i) => n * size[i]) as Dimensions,
            size: dimensions.map((n, i) => n * size[i]) as Dimensions, color, metalness: .12, alpha: 1, ...extra })
    }
    const panel = (x: number, y: number, w: number, h: number) => {
        add([x, y, -.26], [w, h, .19], black)
        add([x, y, -.155], [w * .94, h * .91, .035], screen, { glow: .42 })
        add([x+w*.401,y-h*.466,-.14],[w*.031,h*.013,.029],cool,{glow:1})
        add([x, y - h * .38, -.13], [w * .9, h * .035, .024], accent, { glow: 1.2 })
    }
    const dial = (position: Dimensions, dimensions: Dimensions, color: string, glow = 0) =>
        add(position, [dimensions[0], Math.min(.06,dimensions[1])*size[2]/size[1], dimensions[2]*size[1]/size[2]],
            color, { shape: 'cylinder', pitch: Math.PI / 2, glow })

    switch (id) {
        case 'gaming_pc':
            add([0,.5,-.02],[.96,1,.92],dark)
            add([-.487,.54,0],[.023,.82,.76],'#7B8CB5',{ alpha: .4 })
            add([0,.53,.47],[.84,.88,.06],black)
            for (const [i, y] of [.25,.52,.79].entries()) {
                dial([0,y,.517],[.72,.35,.23],i % 2 ? cool : accent, 2.25)
                dial([0,y,.529],[.48,.41,.145],black)
                dial([0,y,.536],[.15,.42,.048],trim)
            }
            break
        case 'gaming_monitor':
        case 'gaming_monitor_dual':
        case 'gaming_monitor_ultrawide':
            for (const x of id === 'gaming_monitor_dual' ? [-.25,.25] : [0]) {
                const w = id === 'gaming_monitor_dual' ? .48 : .99
                panel(x,.64,w,id === 'gaming_monitor_ultrawide' ? .56 : .65)
                add([x,.18,-.29],[.034,.35,.13],trim)
                add([x,.025,-.08],[w*.45,.05,.75],dark)
            }
            break
        case 'gaming_keyboard':
            add([0,.34,0],[1,.68,1],dark)
            for (let row = 0; row < 4; row++) for (let col = 0; col < 12; col++)
                add([-.448 + col*.081,.78,-.351 + row*.23],[.068,.43,.185],col < 6 ? accent : cool,{ glow: .85 })
            break
        case 'gaming_desk':
        case 'gaming_desk_l': {
            const l = id === 'gaming_desk_l'
            add([0,.96,l ? -.22 : 0],[1,.08,l ? .56 : 1],dark)
            if (l) add([.331,.96,.28],[.338,.08,.44],dark)
            for (const x of [-.44,.44]) for (const z of l && x > 0 ? [-.42,.42] : [-.42,l ? .01 : .42])
                add([x,.47,z],[.045,.93,.065],trim)
            add([0,.9,l ? .04 : .48],[.93,.018,.023],accent,{ glow: 1.15 })
            break
        }
        case 'gaming_chair':
            add([0,.874,-.194],[.5,.117,.143],dark,{pitch:-.12})
            add([0,.563,-.143],[.61,.106,.169],black)
            for (let i=0;i<10;i++) {
                const a=i*Math.PI/5
                dial([.421*Math.sin(a),.032,.421*Math.cos(a)],[.065,.061,.041],black)
            }
            add([0,.43,0],[.8,.12,.81],dark)
            add([0,.73,-.31],[.84,.49,.17],trim,{ pitch: -.12 })
            for (const x of [-.4,.4]) {
                add([x,.68,-.244],[.075,.38,.09],accent)
                add([x,.528,.05],[.12,.05,.49],black)
                add([x,.405,.03],[.07,.24,.12],trim)
            }
            add([0,.22,0],[.16,.38,.16],black,{ shape: 'cylinder' })
            for (let i = 0; i < 5; i++) add([0,.042,0],[.089,.07,.89],trim,{ yaw: i * Math.PI / 5 })
            break
        case 'gaming_console':
            for (const x of [-.108,.108]) add([x,.27,.341],[.062,.11,.079],black,{ shape:'cylinder' })
            add([0,.38,-.16],[.96,.76,.64],dark)
            add([0,.72,-.16],[.97,.14,.66],'#B2B9CE')
            add([0,.53,.164],[.84,.045,.035],cool,{ glow: 1.2 })
            add([0,.12,.34],[.38,.24,.29],trim)
            for (const x of [-.16,.16]) add([x,.15,.38],[.115,.29,.24],black,{ yaw: x * 2 })
            break
        case 'gaming_media_wall':
            add([0,.14,0],[1,.28,1],dark)
            add([0,.637,-.41],[.98,.726,.13],trim)
            for (const x of [-.326,0,.326]) {
                add([x,.14,.49],[.319,.237,.047],trim)
                add([x,.198,.523],[.15,.01,.028],black)
            }
            panel(0,.72,.9,.54)
            break
        case 'gaming_soundbar':
        case 'gaming_speakers':
            for (const x of id === 'gaming_soundbar' ? [0] : [-.36,.36]) {
                add([x,.5,0],[id === 'gaming_soundbar' ? 1 : .28,1,1],dark)
                for (const dx of id === 'gaming_soundbar' ? [-.22,.22] : [0])
                {
                    const width=id === 'gaming_soundbar' ? .067 : .17
                    dial([x+dx,.52,.505],[width,.03,.61],trim)
                    dial([x+dx,.52,.523],[width*.67,.023,.41],black)
                    dial([x+dx,.52,.54],[width*.3,.019,.18],trim)
                }
            }
            break
        case 'gaming_headphones':
            add([0,.05,0],[.9,.1,.86],dark,{ shape: 'cylinder' })
            add([0,.45,0],[.14,.82,.15],trim)
            for (let i=-9;i<=9;i++) {
                const angle=i*Math.PI/18
                add([.39*Math.sin(angle),.64+.31*Math.cos(angle),0],[.096,.068,.21],dark)
            }
            for (const sign of [-1,1]) {
                add([sign*.39,.612,0],[.214,.349,.541],accent)
                add([sign*.27,.612,0],[.112,.324,.508],dark)
            }
            break
        case 'gaming_bean_bag':
            add([0,.32,.02],[1,.64,.95],'#514866',{shape:'cylinder',metalness:0})
            add([0,.57,-.246],[.84,.86,.51],'#625776',{shape:'cylinder',metalness:0,pitch:-.18})
            break
        case 'gaming_acoustic_panels':
            for (const [x,y] of [[-.3,.35],[0,.35],[.3,.35],[-.15,.67],[.15,.67]])
                add([x,y,0],[.302,.7*size[2]/size[1],.37*size[1]/size[2]],y > .4 ? trim : dark,{ shape:'cylinder', pitch:Math.PI/2, sides:6, metalness:0 })
            break
        case 'gaming_neon_sign':
            add([0,.5,-.1],[.96,.86,.14],black)
            for (let index=0; index<5; index++)
                add([(index-2)*.17,.5,(index%2)*.15],[.1,index%2 ? .7 : .43,.3],index%2 ? cool : accent,{ glow:2 })
            break
        case 'gaming_poster':
            add([0,.5,0],[1,1,1],black)
            add([0,.5,.49],[.9,.92,.05],screen)
            add([0,.63,.52],[.7,.12,.035],accent)
            add([0,.43,.52],[.4,.07,.035],cool)
            break
        case 'gaming_blind':
            add([0,.93,0],[1,.14,.94],trim)
            add([0,.029,.035],[.98,.034,.29],trim)
            add([0,.46,.035],[.97,.9,.12],'#B1ABB1',{ metalness:0 })
            break
        case 'gaming_rug_round':
        case 'gaming_rug_rect':
            add([0,.5,0],[1,1,1],'#726880',{ shape:id === 'gaming_rug_round' ? 'cylinder' : 'box', sides:48, metalness:0 })
            break
        case 'gaming_display_ledge':
            add([0,.15,0],[1,.3,1],dark)
            add([0,.6,-.45],[1,.8,.1],trim)
            add([0,.4,.45],[1,.21,.07],accent)
            break
        case 'gaming_cable_tray':
            add([0,.28,0],[1,.56,1],dark)
            for (const z of [-.46,.46]) add([0,.71,z],[1,.58,.075],trim)
    }
    return parts
}
