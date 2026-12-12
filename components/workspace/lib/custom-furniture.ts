import { SphereGeometry, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Quaternion } from 'three'
import { GAMING_ASSETS, gamingParts, isGamingAsset } from './gaming-catalog'

export const CUSTOM_ASSETS = {
    custom_model: { label: 'Build from Shapes', icon: 'Shapes', size: [1, .75, .6] },
    work_surface: { label: 'Work Surface', icon: 'Table', size: [1.8, .75, .75] },
    open_shelving: { label: 'Open Shelving', icon: 'Library', size: [1.2, 1.9, .45] },
    room_divider: { label: 'Room Divider', icon: 'PanelsTopLeft', size: [1.8, 1.65, .35] },
    cafe_counter: { label: 'Café Service Counter', icon: 'Store', size: [3.4, 1.06, 0.8] },
    cafe_banquette: { label: 'Upholstered Banquette', icon: 'Sofa', size: [2.4, 0.96, 0.67] },
    cafe_espresso: { label: 'Espresso Machine', icon: 'Coffee', size: [0.8, 0.49, 0.57] },
    cafe_display: { label: 'Pastry Display Case', icon: 'PanelTop', size: [1.15, 0.66, 0.58] },
    ...GAMING_ASSETS,
} as const

export type CustomAssetId = keyof typeof CUSTOM_ASSETS
export const CUSTOM_ASSET_ENTRIES = Object.entries(CUSTOM_ASSETS).map(([type, { label, icon }]) => ({
    type: type as CustomAssetId, label, category: 'custom' as const, icon,
}))
export type FurniturePalette = { wood: string; upholstery: string; metal: string }
export type Dimensions = [number, number, number]
export const DEFAULT_FURNITURE_PALETTE: FurniturePalette = { wood: '#724C3B', upholstery: '#414A39', metal: '#8E774F' }
export const FURNITURE_SIZE_MULTIPLIER = 1.3
export const MAX_MODEL_PARTS = 32
export type ModelPart = {
    shape: 'box' | 'cylinder'
    position: Dimensions
    size: Dimensions
    finish?: keyof FurniturePalette
    color?: string
    opacity?: number
}

export const DEFAULT_MODEL_PARTS: ModelPart[] = [
    { shape: 'box', position: [0, .71, 0], size: [1, .08, .6], finish: 'wood' },
    { shape: 'cylinder', position: [0, .36, 0], size: [.13, .7, .13], finish: 'metal' },
    { shape: 'box', position: [0, .025, 0], size: [.45, .05, .45], finish: 'metal' },
]

export function modelBounds(parts: readonly ModelPart[]) {
    const low = [0, 1, 2].map(axis => Math.min(...parts.map(part => part.position[axis] - part.size[axis] / 2)))
    const high = [0, 1, 2].map(axis => Math.max(...parts.map(part => part.position[axis] + part.size[axis] / 2)))
    return { size: high.map((n, axis) => n - low[axis]) as Dimensions,
        origin: [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2] as Dimensions }
}

export function isCustomAsset(id: string): id is CustomAssetId {
    return Object.hasOwn(CUSTOM_ASSETS, id)
}

export type GlbPart = { shape: ModelPart['shape']; position: Dimensions; size: Dimensions; color: string; metalness: number; alpha: number;
    padded?: boolean; yaw?: number; pitch?: number; glow?: number; sides?: number; roughness?: number; vertices?: number[] }

export function resolveFurnitureParts(id: CustomAssetId, size: Dimensions, palette = DEFAULT_FURNITURE_PALETTE,
    modelParts = DEFAULT_MODEL_PARTS): GlbPart[] {
    if (isGamingAsset(id)) {
        const gaming = gamingParts(id, size, palette.upholstery === DEFAULT_FURNITURE_PALETTE.upholstery ? undefined : palette.upholstery)
        return id === 'gaming_bean_bag' ? gaming.map(part => ({ ...part, padded: true })) : gaming
    }
    if (id === 'custom_model') {
        const bounds = modelBounds(modelParts)
        const scale = size.map((value, axis) => value / bounds.size[axis])
        return modelParts.map(({ shape, position, size, finish = 'wood', color, opacity = 1 }) => ({
            shape, position: position.map((value, axis) => (value - bounds.origin[axis]) * scale[axis]) as Dimensions,
            size: size.map((value, axis) => value * scale[axis]) as Dimensions,
            color: color ?? palette[finish], metalness: finish === 'metal' ? .65 : 0, alpha: opacity,
        }))
    }
    const parts: GlbPart[] = []
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, metalness = 0, alpha = 1) => {
        parts.push({ shape: 'box', position: [x * size[0], y * size[1], z * size[2]], size: [w * size[0], h * size[1], d * size[2]], color, metalness, alpha })
    }
    const round = (...args: Parameters<typeof box>) => {
        box(...args)
        parts[parts.length - 1].shape = 'cylinder'
    }
    const { wood, upholstery, metal } = palette
    if (id === 'work_surface') {
        box(0, .96, 0, 1, .08, 1, wood)
        for (const z of [-.42,.42]) box(0,.873,z,.88,.095,.046,wood)
        for (const x of [-.44,.44]) box(x,.163,0,.042,.062,.856,metal,.52)
        for (const x of [-.44, .44]) for (const z of [-.42, .42]) box(x, .46, z, .06, .92, .08, metal, .5)
    } else if (id === 'open_shelving') {
        for (const x of [-.48, .48]) box(x, .5, 0, .04, 1, 1, metal, .35)
        for (const y of [.1625,.6125]) box(.131,y,0,.024,.175,.98,wood)
        for (const y of [.05, .275, .5, .725, .975]) box(0, y, 0, .92, .05, 1, wood)
    } else if (id === 'room_divider') {
        for (const y of [.09,.97]) box(0,y,0,1,.06,.38,wood)
        for (let i=-9;i<=9;i++) box(i*.053,.53,0,.036,.82,.28,i%3 ? wood : upholstery)
        for (const x of [-.42, .42]) box(x, .04, 0, .10, .08, 1, metal, .4)
    } else if (id === 'cafe_counter') {
        box(0, .08, 0, .94, .16, .86, wood)
        box(0, .53, 0, .97, .82, .94, upholstery)
        box(0, .96, 0, 1, .08, 1, '#F4E6CE')
        box(0,.906,.483,.965,.025,.028,metal,.68)
        for (let index = 0; index < 26; index++) box((index - 12.5) * .036, .53, .473, .018, .8, .022, wood)
    } else if (id === 'cafe_banquette') {
        box(0, .19, 0, .94, .38, .86, wood)
        box(0,.365,.44,.936,.021,.026,metal,.62)
        for (let i=-1;i<=1;i++) box(i*.333,.43,.02,.329,.13,.96,upholstery)
        box(0, .73, -.41, 1, .54, .18, upholstery)
        for (let index = 0; index < 6; index++) box((index - 2.5) * .162, .75, -.305, .151, .45, .09, upholstery)
    } else if (id === 'cafe_espresso') {
        box(0, .1, 0, 1, .18, 1, metal, .65)
        box(0, .56, -.17, 1, .88, .63, upholstery)
        box(0, .86, .255, 1, .22, .33, metal, .75)
        for (const x of [-.27, 0, .27]) {
            round(x,.286,.289,.129,.182,.181,'#f8f2e9')
            round(x,.38,.289,.109,.01,.15,'#572e1d')
            round(x,.196,.289,.181,.021,.254,'#eee6d8')
            box(x, .70, .23, .11, .12, .14, metal, .75)
            box(x, .64, .33, .07, .045, .26, wood)
            box(x, .86, .429, .055, .065, .024, '#211F1C')
        }
    } else {
        box(0, .10, 0, 1, .20, 1, wood)
        for (const x of [-.488, .488]) {
            box(x, .59, 0, .024, .78, .98, '#BBDEE8', .05, .30)
            for (const z of [-.48, .48]) box(x, .59, z, .024, .78, .04, metal, .65)
        }
        box(0, .97, 0, 1, .035, .98, '#BBDEE8', .05, .28)
        box(0, .59, .482, .96, .78, .018, '#BBDEE8', .05, .28)
        for (const y of [.204,.566]) for (const x of [-.33,0,.33]) {
            round(x,y+.014,0,.257,.028,.51,'#f7ede1')
            round(x,y+.087,0,.184,.119,.365,x===0?'#673625':'#BE793D')
            round(x,y+.16,0,.191,.031,.38,x===0?'#D6A882':'#FAEAD5')
            round(x,y+.194,0,.04,.042,.08,'#A03C36')
        }
        box(0, .55, 0, .97, .027, .82, '#ECE4D5')
    }
    return parts
}

/** Pack the same geometry used by the editor as a self-contained glTF 2.0 binary. */
export function buildFurnitureGlb(id: CustomAssetId, size: Dimensions, palette?: FurniturePalette, modelParts?: ModelPart[]): ArrayBuffer {
    return packRoomSketchGlb(resolveFurnitureParts(id, size, palette, modelParts))
}

export function packRoomSketchGlb(parts: GlbPart[]): ArrayBuffer {
    const shapeKey = (part: GlbPart) => part.padded ? 'padded' : part.vertices ? `mesh-${parts.indexOf(part)}` : part.shape === 'box' ? 'box' : String(part.sides ?? 24)
    const shapes = [...new Set(parts.map(shapeKey))]
    const data: Uint8Array[] = []
    const bufferViews: { buffer: number; byteOffset: number; byteLength: number; target: number }[] = []
    let byteLength = 0
    const accessors = shapes.flatMap(shape => {
        const geometry = shape === 'padded' ? new SphereGeometry(.5,24,16) : shape.startsWith('mesh-') ? new BufferGeometry() : shape === 'box' ? new BoxGeometry(1, 1, 1) : new CylinderGeometry(.5, .5, 1, Number(shape))
        if (shape.startsWith('mesh-')) {
            const vertices = parts[Number(shape.slice(5))].vertices!
            geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
            geometry.setIndex(Array.from({ length: vertices.length / 3 }, (_, i) => i))
            geometry.computeVertexNormals()
        }
        geometry.computeBoundingBox()
        const min = geometry.boundingBox!.min.toArray(), max = geometry.boundingBox!.max.toArray()
        const { position, normal } = geometry.attributes
        const indices = geometry.index!
        for (const attribute of [position, normal, indices]) {
            const array = attribute.array
            data.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength))
            bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: array.byteLength, target: attribute === indices ? 34963 : 34962 })
            byteLength += Math.ceil(array.byteLength / 4) * 4
        }
        geometry.dispose()
        const offset = bufferViews.length - 3
        return [
            { bufferView: offset, componentType: 5126, count: position.count, type: 'VEC3', min, max },
            { bufferView: offset + 1, componentType: 5126, count: normal.count, type: 'VEC3' },
            { bufferView: offset + 2, componentType: 5123, count: indices.count, type: 'SCALAR' },
        ]
    })
    const materials = parts.map(part => {
        const color = new Color(part.color)
        return { pbrMetallicRoughness: { baseColorFactor: [color.r, color.g, color.b, part.alpha], metallicFactor: part.metalness, roughnessFactor: part.roughness ?? .65 },
            ...(part.glow && { emissiveFactor: [color.r, color.g, color.b], extensions: { KHR_materials_emissive_strength: { emissiveStrength: part.glow } } }),
            ...(part.alpha < 1 ? { alphaMode: 'BLEND', doubleSided: true } : {}), ...(part.vertices && { doubleSided: true }) }
    })
    const json = new TextEncoder().encode(JSON.stringify({
        asset: { version: '2.0', generator: 'RoomSketch' }, scene: 0,
        scenes: [{ nodes: parts.map((_, index) => index) }],
        ...(parts.some(part => part.glow) && { extensionsUsed: ['KHR_materials_emissive_strength'] }),
        nodes: parts.map((part, index) => ({ mesh: index, translation: part.position, scale: part.size,
            ...(part.pitch || part.yaw ? { rotation: new Quaternion().setFromEuler(new Euler(part.pitch ?? 0, part.yaw ?? 0, 0)).toArray() } : {}) })),
        meshes: parts.map((part, material) => {
            const offset = shapes.indexOf(shapeKey(part)) * 3
            return { primitives: [{ attributes: { POSITION: offset, NORMAL: offset + 1 }, indices: offset + 2, material }] }
        }),
        materials, buffers: [{ byteLength }], bufferViews, accessors,
    }))
    const paddedJson = Math.ceil(json.length / 4) * 4
    const result = new ArrayBuffer(28 + paddedJson + byteLength)
    const view = new DataView(result)
    for (const [offset, value] of [[0, 0x46546c67], [4, 2], [8, result.byteLength], [12, paddedJson],
        [16, 0x4e4f534a], [20 + paddedJson, byteLength], [24 + paddedJson, 0x004e4942]]) view.setUint32(offset, value, true)
    const bytes = new Uint8Array(result)
    bytes.fill(0x20, 20, 20 + paddedJson)
    bytes.set(json, 20)
    data.forEach((array, index) => bytes.set(array, 28 + paddedJson + bufferViews[index].byteOffset))
    return result
}
