import type { FloorPlanState } from './constants'
import type { PlacedLight } from '../lights-constant'
import { resolveLightTransform } from './lights/resolveLightPosition'
import type { PlacedFurniture } from './furniture-constants'
import { LIGHT_FIXTURE_DEFAULTS } from '../lights-constant'
import { toggleLightPower } from './light-power'

/** Older projects stored these fixtures as furniture with decorative glow only. */
export function furnitureLight(f: PlacedFurniture): PlacedLight | null {
    if (f.type !== 'lamp' && f.type !== 'led_strip') return null
    const type = f.type === 'lamp' ? 'floor_lamp' : 'shelf_strip'
    return { ...LIGHT_FIXTURE_DEFAULTS[type], id: f.id, type, x: f.x, z: f.z,
        heightOffset: (f.heightOffset ?? 0) + (type === 'shelf_strip' ? 2.4 * f.scale : 0),
        scale: f.scale, width: type === 'shelf_strip' ? (f.targetWidth ?? 1.2) : undefined,
        enabled: f.lightEnabled, castShadow: false }
}

export function workspaceLights(fp: FloorPlanState): PlacedLight[] {
    const ids = new Set(fp.lights.map(light => light.id))
    return [...fp.lights, ...fp.furniture.flatMap(f => {
        const light = furnitureLight(f)
        return light && !ids.has(light.id) ? [light] : []
    })]
}

export function toggleWorkspaceLight(fp: FloorPlanState, id: string): FloorPlanState {
    if (fp.lights.some(light => light.id === id)) return { ...fp, lights: fp.lights.map(light =>
        light.id === id ? toggleLightPower(light) : light) }
    return { ...fp, furniture: fp.furniture.map(f =>
        f.id === id && furnitureLight(f) ? { ...f, lightEnabled: f.lightEnabled === false } : f) }
}

/** Shared by the editor and MCP validation: controls follow fixture anchors,
 * never camera occlusion or the illumination/shadow budget. */
export function lightControlPosition(light: PlacedLight, fp: FloorPlanState): [number, number, number] | null {
    if (light.type === 'string_lights') {
        const nodes = (light.pathNodeIds ?? []).map(id => fp.lineNodes.find(node => node.id === id))
        if (nodes.length < 2 || nodes.some(node => !node)) return null
        const node = nodes[Math.floor(nodes.length / 2)]!
        const position: [number, number, number] = [node.x, light.heightOffset + .3, node.z]
        return position.every(Number.isFinite) ? position : null
    }
    const transform = resolveLightTransform(light, fp)
    if (!transform) return null
    const [x, y, z] = transform.pos
    const position: [number, number, number] = [x, y + (light.type === 'floor_lamp' ? 1.65 * light.scale : .3), z]
    return position.every(Number.isFinite) ? position : null
}
