import { Box3, Color, RectAreaLight, Vector3 } from 'three'
import type { FloorPlanState } from './constants'
import type { RoomSceneConfig } from './scene-config'
import type { SceneQuality } from '../hooks/useSceneQuality'
import type { LightContainment } from './lights/light-containment'
import { physicalOpenings } from './physical-walls'
import type { SunVector } from './sunPosition'

/** Fit the sun to the visible building, including displaced plans and upper floors.
 * A sphere keeps coverage independent of compass heading. Bias scales with texel size. */
export function fitSunShadow(bounds: Box3, vector: SunVector, resolution: number) {
    const center = bounds.getCenter(new Vector3())
    const extent = Math.max(3, bounds.getSize(new Vector3()).length() * .54)
    const direction = new Vector3(vector.x, Math.max(.05, vector.y), vector.z).normalize()
    // Move the projection in whole shadow texels as scene bounds change.
    const right = new Vector3(0, 1, 0).cross(direction)
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0)
    else right.normalize()
    const up = direction.clone().cross(right)
    const texel = 2 * extent / resolution
    const x = center.dot(right), y = center.dot(up)
    center.addScaledVector(right, Math.round(x / texel) * texel - x)
    center.addScaledVector(up, Math.round(y / texel) * texel - y)
    const position = center.clone().addScaledVector(direction, extent * 2)
    const grazing = 1 - direction.y
    return {
        center, direction, position, extent, far: extent * 4,
        normalBias: Math.min(.025, Math.max(.002, texel * (.55 + .35 * grazing))),
        bias: -(.13 + .09 * grazing) * texel / (extent * 4),
        // Broader penumbra at grazing angles. Keep a world-space target
        // and cap the PCF spread so that contact edges stay grounded.
        radius: Math.min(4.5, Math.max(1.6, (.019 + .011 * grazing) / texel)),
    }
}

type AperturePlan = Pick<FloorPlanState, 'rooms' | 'openings' | 'roomHeight' | 'lineNodes' | 'closedShapes'>
type Zone = { id: string; bounds: LightContainment['bounds']; inset: number }

function daylightZones(fp: AperturePlan) {
    const zones: Zone[] = []
    for (const room of fp.rooms) {
        if (room.wallType === 'open' || room.wallType === 'railing') continue
        zones.push({ id: room.id, bounds: [room.x, room.x + room.width, room.z, room.z + room.depth], inset: room.wallThickness ?? .15 })
    }
    const nodes = new Map(fp.lineNodes.map(node => [node.id, node]))
    for (const shape of fp.closedShapes ?? []) {
        const points = shape.nodeIds.map(id => nodes.get(id)).filter(node => !!node)
        if (points.length < 3 || shape.cutout?.enabled) continue
        const xs = points.map(p => p.x), zs = points.map(p => p.z)
        const bounds: Zone['bounds'] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
        const area = Math.abs(points.reduce((sum, a, i) => {
            const b = points[(i + 1) % points.length]
            return sum + a.x * b.z - b.x * a.z
        }, 0)) / 2
        // The containment shader supports a box and one plane. Don't leak light
        // across a neighbouring room by approximating a concave footprint.
        if (Math.abs(area - (bounds[1] - bounds[0]) * (bounds[3] - bounds[2])) < .001)
            zones.push({ id: shape.id, bounds, inset: .075 })
    }
    return zones
}

export function daylightWindows(fp: AperturePlan, quality: SceneQuality) {
    const zones = daylightZones(fp)
    const windows = physicalOpenings(fp).flatMap(({ opening, a, b }) => {
        const { width, height, sillHeight } = opening
        if (opening.type !== 'window' || !(width > 0 && height > 0 && Number.isFinite(sillHeight))) return []
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2
        const nx = (a.z - b.z) / width, nz = (b.x - a.x) / width
        const zoneAt = (offset: number) => zones.find(({ bounds: [l, r, t, d] }) =>
            x + nx * offset > l && x + nx * offset < r && z + nz * offset > t && z + nz * offset < d)
        const front = zoneAt(.04), back = zoneAt(-.04)
        const zone = front ?? back
        if (!zone || (front && back)) return [] // interior partitions have no exterior sky
        const dx = front ? nx : -nx, dz = front ? nz : -nz
        const t = zone.inset - .005
        const [l, r, top, bottom] = zone.bounds
        const containment: LightContainment = {
            bounds: [l + t, r - t, top + t, bottom - t],
            heights: [-.02, fp.roomHeight + .005],
            plane: [dx, dz, -dx * x - dz * z],
        }
        const transmission = opening.glazing === 'smoked' ? .4 : opening.glazing === 'frosted' ? .75 : 1
        return [{
            id: opening.id, room: zone.id, width, height, dx, dz, containment, transmission,
            position: new Vector3(x + dx * zone.inset, sillHeight + height / 2, z + dz * zone.inset),
            rotation: Math.atan2(-dx, -dz), area: width * height * transmission,
        }]
    }).sort((a, b) => b.area - a.area || a.id.localeCompare(b.id))
    // Cover distinct rooms before giving a second window to the same room.
    const seen = new Set<string>()
    const first: typeof windows = [], rest: typeof windows = []
    for (const window of windows) {
        const bucket = seen.has(window.room) ? rest : first
        bucket.push(window)
        seen.add(window.room)
    }
    return [...first, ...rest].slice(0, quality === 'high' ? 4 : quality === 'balanced' ? 2 : 0)
}

/** Keep daylight nodes distinct from practical area lights on the GPU backend. */
export class WindowAreaLight extends RectAreaLight {}

export type DaylightWindow = ReturnType<typeof daylightWindows>[number]
type MaterialColors = Record<string, { color: string }>

/** Window fill is in linear RGB. The footprint is floor-local on both backends. */
export function windowLighting(window: DaylightWindow, windows: DaylightWindow[], options: {
    finish?: RoomSceneConfig
    openings: AperturePlan['openings']
    walls: MaterialColors
    floors: MaterialColors
    direction: Vector3
    sunColor: string
    atmosphere: { sun: number; environment: number }
    night: boolean
    bounce: boolean
}) {
    const { finish, walls, floors, direction, atmosphere, night } = options
    const facing = Math.max(0, -direction.x * window.dx - direction.z * window.dz)
    const direct = Math.min(1, facing * atmosphere.sun)
    const sky = new Color('#ddecff').lerp(new Color(options.sunColor), .2 + .65 * direct)
    // Give sun-facing apertures a brighter highlight without lifting the
    // whole room exposure or increasing the fill on shaded elevations.
    const intensity = night ? 0 : (2.2 * atmosphere.environment + 1.6 * direct + 1.8 * direct * direct) * window.transmission
    const [left, right, top, bottom] = window.containment.bounds
    const width = right - left, depth = bottom - top
    const area = Math.max(1, width * depth)
    // Half energy at about 60% of the room span, bounded for studios and halls.
    const distance = Math.min(4, Math.max(1.5, .6 * Math.sqrt(area)))
    const decay = 1 / (distance * distance)
    if (!options.bounce || !intensity) return { sky, intensity, decay, bounce: undefined }

    const height = window.containment.heights[1]
    // Six diffuse patches, projected into constant + first-order irradiance.
    // Axis signs point from a receiver toward each reflecting surface.
    const patches: { color: Color; surface: number; axis: 'x' | 'y' | 'z'; sign: number }[] = []
    const tint = new Color(0)
    const gradient = { x: new Color(0), y: new Color(0), z: new Color(0) }
    let total = 0
    for (const side of ['north', 'south', 'east', 'west'] as const) {
        const override = finish?.wallOverrides?.[side]
        const material = override?.material ?? finish?.wallMaterial
        const paint = override?.color ?? finish?.wallColor ?? '#ffffff'
        const color = material && material !== 'paint' && finish?.wallMaterialSide !== 'exterior'
            ? walls[material]?.color ?? paint : paint
        let surface = height * (side === 'north' || side === 'south' ? width : depth)
        for (const opening of options.openings) {
            if (opening.roomId === window.room && opening.wall === side) {
                surface -= Math.max(0, opening.width * opening.height)
            }
        }
        if (surface <= 0) continue
        patches.push({ color: new Color(color), surface,
            axis: side === 'north' || side === 'south' ? 'z' : 'x',
            sign: side === 'north' || side === 'west' ? -1 : 1 })
    }
    const floor = new Color(floors[finish?.floorMaterial ?? '']?.color ?? '#ffffff')
    patches.push({ color: floor, surface: area, axis: 'y', sign: -1 },
        { color: new Color(finish?.ceilingColor ?? '#ffffff'), surface: area, axis: 'y', sign: 1 })
    const energy = patches.map(({ color, surface, axis, sign }) => {
        // A high sun deposits more energy on the floor, a grazing sun on
        // the far wall. Diffuse sky is biased downward even on cloudy days.
        const skyWeight = axis === 'y' ? (sign === -1 ? 1.8 : .25) : 1
        const projected = Math.max(0, -direction[axis] * sign)
        const flux = surface * (skyWeight + direct * 4 * projected)
        const reflected = color.clone().multiplyScalar(flux)
        tint.add(reflected)
        gradient[axis].add(reflected.clone().multiplyScalar(sign))
        total += flux
        return reflected
    })
    tint.multiplyScalar(1 / total)
    const glass = windows.reduce((sum, item) => sum + (item.room === window.room ? item.area : 0), 0)
    // Approximate diffuse transfer between distinct patches. Each sender
    // distributes at most its incident energy. Opposite faces see more
    // of one another than perpendicular faces at the same area.
    const weight = .68 * window.width * window.height / Math.max(area, glass * 3)
    const bounce = tint.clone().multiplyScalar(.72)
    const links = patches.map(from => {
        const row = patches.map(to => from === to ? 0 : to.surface * (from.axis === to.axis ? 1.5 : 1))
        const sum = row.reduce((a,b)=>a+b,0)
        return row.map(value => value / sum)
    })
    let incoming = energy
    const transfer = new Color()
    for (const share of [.2,.08]) {
        incoming = patches.map(({color, axis, sign}, i) => {
            const flux = new Color(0)
            incoming.forEach((source,j) => flux.add(transfer.copy(source).multiplyScalar(links[j][i])))
            flux.multiply(color)
            bounce.add(flux.clone().multiplyScalar(share / total))
            gradient[axis].add(flux.clone().multiplyScalar(sign * share / .72))
            return flux
        })
    }
    bounce.multiplyScalar(weight)
    for (const component of Object.values(gradient)) component.multiplyScalar(.52 * .72 * weight / total)
    return { sky, intensity, decay, bounce, gradient }
}
