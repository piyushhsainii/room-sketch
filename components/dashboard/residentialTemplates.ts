import {
    DEFAULT_FP,
    DEFAULT_SCENE_CONFIG,
    type EditorOpening,
    type EditorRoom,
} from '../workspace/lib/constants'
import type { FurnitureType, PlacedFurniture } from '../workspace/lib/furniture-constants'
import { migrateToMultiFloor } from '../workspace/lib/migrateToMultiFloor'
import type { RoomSceneConfig } from '../workspace/lib/scene-config'
import { FURNITURE_SIZE_MULTIPLIER } from '../workspace/lib/custom-furniture'
import apartment from '../landing/apartment.json'

type Wall = EditorOpening['wall']
type FurniturePlacement = [type: FurnitureType, x: number, z: number, rotation?: number, scale?: number]

function room(id: string, label: string, x: number, z: number, width: number, depth: number): EditorRoom {
    return { id, label, x, z, width, depth, wallThickness: 0.12 }
}

function opening(roomId: string, wall: Wall, position: number, type: 'door' | 'opening' | 'window', width: number): EditorOpening {
    return {
        id: `${roomId}-${wall}-${type}-${position}`,
        roomId, wall, position, type, width,
        variant: { door: 'door-swing-single', opening: 'opening-rect', window: 'window-fixed' }[type],
        height: type === 'window' ? 1.4 : 2.1,
        sillHeight: type === 'window' ? 0.9 : 0,
        swingDirection: 'inward',
    }
}

// Shared partitions have a matching opening on the other room's wall.
function passage(
    first: [EditorRoom, Wall, number],
    second: [EditorRoom, Wall, number],
    width = 0.9,
    type: 'door' | 'opening' = 'door',
) {
    const [roomA, wallA, positionA] = first
    const [roomB, wallB, positionB] = second
    return [
        opening(roomA.id, wallA, positionA, type, width),
        opening(roomB.id, wallB, positionB, 'opening', width),
    ]
}

function createResidence(
    rooms: EditorRoom[],
    openings: EditorOpening[],
    placements: FurniturePlacement[],
    finishes: RoomSceneConfig[],
) {
    const furniture: PlacedFurniture[] = placements.map(([type, x, z, rotation = 0, scale = 1], index) => ({
        id: `furniture-${index}`, type, x, z, rotation, scale,
        finishPalette: { wood: '#ba9876', upholstery: '#839d90', metal: '#414746' },
    }))
    const plan = migrateToMultiFloor({
        ...structuredClone(DEFAULT_FP),
        roomHeight: 2.8,
        rooms, openings, furniture,
        lights: rooms.map(({ id, x, z, width, depth }) => ({
            id: `${id}-light`, type: 'ceiling_recessed',
            x: x + width / 2, z: z + depth / 2, heightOffset: 2.65,
            color: '#fff4e6', intensity: 3, scale: 1, castShadow: false,
        })),
    })
    return {
        plan,
        sceneConfig: {
            ...structuredClone(DEFAULT_SCENE_CONFIG),
            ambientIntensity: 0.85,
            wallTextured: true,
            doorStyle: 'wood_oak' as const,
            globalFloorMaterial: 'wood-oak' as const,
            rooms: finishes,
        },
    }
}

/** Layout shared with the orthographic cameras in scripts/hero-apartment.py. */
export function createHeroApartment() {
    const { width, depth, partition, bedroomDepth, entry, bedroomDoor, bathroomDoor, windows } = apartment
    const living = room('living', 'Living & kitchen', 0, 0, partition, depth)
    const bedroom = room('bedroom', 'Bedroom', partition, 0, width - partition, bedroomDepth)
    const bath = room('bath', 'Bathroom', partition, bedroomDepth, width - partition, depth - bedroomDepth)
    const rooms = [living, bedroom, bath]
    const openings = [
        ...passage([bedroom, 'west', bedroomDoor], [living, 'east', bedroomDoor]),
        ...passage([bath, 'west', bathroomDoor - bedroomDepth], [living, 'east', bathroomDoor], .86),
        opening(living.id, 'south', entry, 'door', .96),
    ]
    for (const door of openings) {
        if (door.type !== 'door') continue
        door.isOpen = door.roomId !== living.id
        door.openAmount = door.isOpen ? 1 : 0
        // On these west partitions the renderer's positive swing projects into the hall.
        if (door.wall === 'west') door.swingDirection = 'outward'
    }
    for (const side of Object.keys(windows) as Wall[]) {
        for (const [center, span] of windows[side]) {
            const host = side !== 'east' ? living : center < bedroomDepth ? bedroom : bath
            const sillHeight = side === 'north' ? 1.07 : host === bath ? 1.5 : .46
            openings.push({
                ...opening(host.id, side, center - host.z, 'window', span),
                sillHeight, height: 2.46 - sillHeight, glazing: host === bath ? 'frosted' : 'clear',
            })
        }
    }

    const result = createResidence(rooms, openings, [], [
        { roomId: living.id, wallColor: '#f4f1eb' },
        { roomId: bedroom.id, wallColor: '#eeeae2' },
        { roomId: bath.id, wallColor: '#edf0ee', floorMaterial: 'tile-ceramic' },
    ])
    const state = result.plan.floors[0].state
    state.roomHeight = 2.75
    const furniture = state.furniture
    // Authored GLBs face -Z. The layout records counterclockwise degrees from +Z.
    type Asset = [FurnitureType, number, number, number?, number?, number?]
    for (const [type, x, z, degrees = 0, scale = 1, heightOffset = 0] of apartment.assets as Asset[]) {
        furniture.push({
            id: `apartment-${furniture.length}`, type, x, z, heightOffset, scale,
            rotation: (180 - degrees) * Math.PI / 180,
            ...(type === 'armchair_moss' ? { materialTint: '#335579' } : {}),
        })
    }
    function fixture(type: FurnitureType, x: number, z: number, w: number, d: number, h: number, heightOffset = 0, rotation = 0) {
        furniture.push({
            id: `fixture-${furniture.length}`, type, x, z, rotation, scale: 1, heightOffset,
            targetWidth: w / FURNITURE_SIZE_MULTIPLIER, targetDepth: d / FURNITURE_SIZE_MULTIPLIER, targetHeight: h,
        })
    }
    for (let i = 0; i < 7; i++) {
        const x = .65 + i * .63
        fixture(i === 2 ? 'kitchen_sink' : i === 5 ? 'kitchen_stove' : 'kitchen_cabinet_base', x, .42, .625, .64, .93)
        if (i >= 4) fixture('kitchen_cabinet_wall', x, .275, .62, .36, .82, 1.51)
    }
    fixture('kitchen_fridge', 5.126, .45, .735, .7, 2.13)
    fixture('toilet', 7.91, 4.74, .48, .77, .77)
    fixture('bathtub', 9.03, 5.55, 1.87, .88, .6, 0, Math.PI / 2)
    furniture.push({
        id: 'vanity', type: 'custom_model', modelLabel: 'Bathroom vanity', x: 6.63, z: 4.65, rotation: 0, scale: 1,
        modelParts: [
            { shape: 'box', position: [0, .415, 0], size: [1.23, .83, .56], color: '#bf956b' },
            { shape: 'box', position: [0, .86, 0], size: [1.28, .06, .59], color: '#faf9f4' },
            { shape: 'box', position: [0, .94, .06], size: [.62, .1, .36], color: '#e0ded7' },
            { shape: 'cylinder', position: [0, 1, -.19], size: [.05, .22, .05], color: '#646464' },
        ],
    })
    for (const [x, z, targetWidth, targetDepth] of [[2.1, 4.8, 2.92, 2.89], [7.97, 1.99, 2.84, 2.62], [8.12, 5.82, .65, 1.06]]) {
        // The plan canvas paints in array order. Keep rugs underneath the seating.
        furniture.unshift({
            id: `rug-${furniture.length}`, type: 'gaming_rug_rect', x, z, rotation: 0, scale: 1,
            targetWidth, targetDepth, materialTint: '#d7cbbb',
        })
    }
    return result
}

export function createStudioApartment() {
    const studio = room('studio', 'Living, kitchen & sleeping', 0, 0, 7, 4.5)
    const bath = room('studio-bath', 'Bathroom', 0, 4.5, 2.4, 2.3)
    const entry = room('studio-entry', 'Entry', 2.4, 4.5, 4.6, 2.3)

    return createResidence([studio, bath, entry], [
        ...passage([studio, 'south', 4.8], [entry, 'north', 2.4], 1.8, 'opening'),
        ...passage([bath, 'east', 1.65], [entry, 'west', 1.65], 0.8),
        opening(entry.id, 'south', 3.6, 'door', 0.95),
        opening(studio.id, 'north', 1.6, 'window', 1.8),
        opening(studio.id, 'east', 2.7, 'window', 2.1),
        opening(bath.id, 'west', 0.7, 'window', 0.65),
    ], [
        ['bed_double', 1.5, 1.55], ['side_table', 2.9, 1.45],
        ['wardrobe', 0.62, 3.75, Math.PI / 2, 0.8],
        ['sofa', 6.37, 2.75, -Math.PI / 2, 0.82], ['coffee_table', 5.15, 2.72, Math.PI / 2, 0.8],
        ['kitchen_fridge', 3.45, 0.52], ['kitchen_cabinet_base', 4.3, 0.5],
        ['kitchen_sink', 5.15, 0.5], ['kitchen_stove', 6.05, 0.5],
        ['plant', 6.52, 4.12], ['shower', 0.72, 5.2], ['toilet', 1.75, 5.08],
        ['shoe_rack', 3.8, 6.3, 0, 0.66],
    ], [
        { roomId: studio.id, wallColor: '#f0efe7', wallOverrides: { north: { color: '#c6d3c7' } } },
        { roomId: bath.id, floorMaterial: 'tile-ceramic', wallColor: '#f0efe7' },
        { roomId: entry.id, wallColor: '#f0efe7' },
    ])
}

export function createFamilyHome() {
    const living = room('family-living', 'Living room', 0, 0, 5, 4.5)
    const kitchen = room('family-kitchen', 'Kitchen & dining', 7, 0, 5, 4.5)
    const hall = room('family-hall', 'Entry & hallway', 5, 0, 2, 11)
    const firstBed = room('family-bedroom-1', 'Bedroom 2', 0, 4.5, 5, 3)
    const secondBed = room('family-bedroom-2', 'Bedroom 3', 0, 7.5, 5, 3.5)
    const mainBed = room('family-primary', 'Primary bedroom', 7, 7, 5, 4)
    const bath = room('family-bath', 'Bathroom', 7, 4.5, 5, 2.5)

    return createResidence([living, kitchen, hall, firstBed, secondBed, mainBed, bath], [
        ...passage([living, 'east', 2.3], [hall, 'west', 2.3], 1.5, 'opening'),
        ...passage([kitchen, 'west', 2.3], [hall, 'east', 2.3], 1.4, 'opening'),
        ...passage([firstBed, 'east', 1.5], [hall, 'west', 6]),
        ...passage([secondBed, 'east', 1.2], [hall, 'west', 8.7]),
        ...passage([bath, 'west', 1.25], [hall, 'east', 5.75]),
        ...passage([mainBed, 'west', 1.6], [hall, 'east', 8.6]),
        opening(hall.id, 'north', 1, 'door', 1),
        opening(living.id, 'north', 2.5, 'window', 2.6),
        opening(kitchen.id, 'east', 2.4, 'window', 2),
        opening(firstBed.id, 'west', 1.5, 'window', 1.55),
        opening(secondBed.id, 'south', 2.3, 'window', 1.8),
        opening(mainBed.id, 'south', 2.5, 'window', 2.3),
        opening(bath.id, 'east', 1.25, 'window', 0.85),
    ], [
        ['sofa', 2.22, 0.77, Math.PI], ['coffee_table', 2.2, 2.1],
        ['single_sofa', 1.05, 3.45, Math.PI / 2], ['plant', 4.25, 3.8],
        ['kitchen_fridge', 7.6, 0.55], ['kitchen_cabinet_base', 8.47, 0.54],
        ['kitchen_sink', 9.35, 0.54], ['kitchen_stove', 10.23, 0.54],
        ['dining_table', 9.8, 2.85, 0, 0.87],
        ['chair', 8.45, 2.85, Math.PI / 2], ['chair', 11.15, 2.85, -Math.PI / 2],
        ['chair', 9.8, 1.96, Math.PI], ['chair', 9.8, 3.72],
        ['bed_single', 1.05, 5.95], ['desk', 3.1, 5.04, 0, 0.75],
        ['desk_chair', 3.1, 5.95, 0, 0.82], ['wardrobe', 3.55, 6.91, Math.PI, 0.75],
        ['bed_single', 1.05, 9.05], ['desk', 3.15, 10.45, Math.PI, 0.75],
        ['desk_chair', 3.15, 9.55, Math.PI, 0.82], ['wardrobe', 3.4, 8.05, 0, 0.75],
        ['bed_double', 9.75, 8.55], ['side_table', 8.22, 7.67], ['side_table', 11.28, 7.67],
        ['wardrobe', 11.34, 10.11, -Math.PI / 2, 0.85], ['bathtub', 10.79, 5.17],
        ['toilet', 8.8, 5.02],
    ], [
        { roomId: living.id, wallColor: '#f3ede2', wallOverrides: { south: { color: '#d2dbce' } } },
        { roomId: kitchen.id, wallColor: '#f1eee6', floorMaterial: 'tile-ceramic' },
        { roomId: hall.id, wallColor: '#f3ede2' },
        { roomId: firstBed.id, wallColor: '#e5ebe4' },
        { roomId: secondBed.id, wallColor: '#f1e5df' },
        { roomId: mainBed.id, wallColor: '#eee9e0', wallOverrides: { north: { color: '#ccc7b8' } } },
        { roomId: bath.id, wallColor: '#ebefed', floorMaterial: 'tiles' },
    ])
}

export function createLinenCourt() {
    const rooms = [
        room('main', 'Primary bedroom', 0, 0, 4.6, 4.4),
        room('bath', 'Bathroom', 4.6, 0, 2.8, 4.4),
        room('guest', 'Guest bedroom', 7.4, 0, 4.6, 4.4),
        room('living', 'Living and dining', 0, 4.4, 8, 5.6),
        room('kitchen', 'Kitchen', 8, 4.4, 4, 5.6),
    ]
    const openings = [
        opening('main', 'south', 3.7, 'door', 0.94),
        opening('bath', 'south', 1.4, 'door', 0.9),
        opening('guest', 'south', 1.55, 'door', 0.94),
        opening('living', 'east', 2.6, 'opening', 2.6),
        opening('living', 'south', 4.1, 'door', 1),
        opening('main', 'west', 1.9, 'window', 2),
        opening('guest', 'east', 1.9, 'window', 2),
        opening('bath', 'north', 1.88, 'window', 0.85),
        opening('living', 'south', 1.8, 'window', 2.2),
        opening('living', 'south', 6.4, 'window', 1.9),
        opening('kitchen', 'south', 2, 'window', 2),
    ]
    const furniture: PlacedFurniture[] = []
    function place(type: FurnitureType, x: number, z: number, degrees = 0, heightOffset = 0, fixture?: number[]) {
        furniture.push({
            id: 'linen-' + furniture.length, type, x, z, rotation: degrees * Math.PI / 180, scale: 1, heightOffset,
            ...(fixture && {
                targetWidth: fixture[0] / FURNITURE_SIZE_MULTIPLIER,
                targetDepth: fixture[1] / FURNITURE_SIZE_MULTIPLIER, targetHeight: fixture[2],
                finishPalette: { wood: '#bb9269', metal: '#514842', upholstery: '#e2d8c6' },
            }),
        })
    }
    place('studio_bed_pearl', 2.25, 1.4, 180, 0)
    place('studio_bed_igea', 9.78, 1.4, 180, 0)
    place('studio_side_table_marais', 0.85, 0.55, 180, 0)
    place('studio_light_mushroom', 0.85, 0.55, 0, 0.55)
    place('studio_side_table_marais', 3.65, 0.55, 180, 0)
    place('studio_light_mushroom', 3.65, 0.55, 0, 0.55)
    place('studio_side_table_marais', 8.48, 0.55, 180, 0)
    place('studio_light_mushroom', 8.48, 0.55, 0, 0.55)
    place('studio_side_table_marais', 11.08, 0.55, 180, 0)
    place('studio_light_mushroom', 11.08, 0.55, 0, 0.55)
    place('studio_wardrobe_handleless', 1.4, 3.94, 0, 0)
    place('studio_wardrobe_handleless', 10.6, 3.94, 0, 0)
    place('sofa_dune', 3.1, 7.4, 270, 0)
    place('studio_console_minimal', 0.39, 7.4, 90, 0)
    place('armchair_dune', 1.05, 9, 50, 0)
    place('studio_side_table_bali', 1.58, 7.4, 0, 0)
    place('studio_decor_palm', 0.63, 5.45, 0, 0)
    place('studio_dining_oval', 6.25, 7.52, 0, 0)
    place('studio_chair_woven', 5.78, 6.7, 180, 0)
    place('studio_chair_woven', 5.78, 8.34, 0, 0)
    place('studio_chair_woven', 6.72, 6.7, 180, 0)
    place('studio_chair_woven', 6.72, 8.34, 0, 0)
    place('studio_decor_celadon', 6.25, 7.52, 0, 0.76)
    place('kitchen_fridge', 11.46, 5.1, 270, 0, [0.8, 0.76, 2])
    place('kitchen_sink', 11.46, 6.162, 270, 0, [0.95, 0.64, 0.9])
    place('kitchen_cabinet_base', 11.46, 7.2476, 270, 0, [0.83, 0.64, 0.9])
    place('kitchen_stove', 11.46, 8.3332, 270, 0, [0.86, 0.64, 0.9])
    place('kitchen_island', 9.38, 7.18, 90, 0, [1.75, 0.84, 0.91])
    place('studio_decor_bowl', 9.38, 7.18, 0, 0.91)
    place('shower', 5.36, 0.81, 0, 0, [1.14, 1.22, 2.1])
    place('toilet', 6.79, 0.62, 0, 0, [0.62, 0.82, 0.82])
    place('kitchen_sink', 6.91, 2.4, 270, 0, [1.1, 0.58, 0.85])
    const home = createResidence(rooms, openings, [], rooms.map(({ id }) => ({
        roomId: id, wallColor: '#E8DDC9', floorMaterial: id === 'bath' ? 'tile-ceramic' : 'wood-oak',
    })))
    const floor = home.plan.floors[0].state
    floor.furniture = furniture
    floor.lights = [
        { id: 'e49', type: 'ceiling_recessed', x: 2.3, z: 2.9, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e50', type: 'ceiling_recessed', x: 9.7, z: 2.9, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e51', type: 'ceiling_recessed', x: 6, z: 2, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e52', type: 'ceiling_recessed', x: 2, z: 7, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e53', type: 'ceiling_pendant', x: 6.25, z: 7.52, heightOffset: 2.2, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e54', type: 'ceiling_pendant', x: 10, z: 7.18, heightOffset: 2.2, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e55', type: 'ceiling_recessed', x: 10, z: 5.65, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
        { id: 'e56', type: 'ceiling_recessed', x: 4.6, z: 5.4, heightOffset: 2.65, color: '#ffedcf', intensity: 3, scale: 1, castShadow: false },
    ]
    return home
}
