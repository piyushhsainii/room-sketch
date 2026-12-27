import type { PlacedFurniture } from './furniture-constants'

export type CounterProfile = NonNullable<PlacedFurniture['counterProfile']>
export const defaultCounter: CounterProfile = { version: 1, radius: 38, thickness: 38, arched: false }

type CounterItem = Pick<PlacedFurniture, 'type' | 'variant' | 'forceProcedural' | 'counterProfile'>

export function supportsCounter(item: CounterItem) {
    return ['commode', 'kitchen_sink', 'kitchen_cabinet_base'].includes(item.type) &&
        !item.forceProcedural && item.variant !== 'classical'
}

export function counterLimits(width: number, depth: number, height: number) {
    return {
        radius: Math.min(160, Math.floor(Math.min(width, depth) * 150)),
        thickness: Math.min(90, Math.floor(height * 120)),
    }
}

export function counterFits(width: number, depth: number, height: number) {
    return width >= .4 && depth >= .3 && height >= .4 &&
        [width, depth, height].every(value => Number.isFinite(value) && value <= 12)
}

export function counterDimensions(item: CounterItem, width: number, depth: number, height: number) {
    const profile = item.counterProfile
    if (!supportsCounter(item) || profile?.version !== 1 || !counterFits(width, depth, height)) return
    const limits = counterLimits(width, depth, height)
    function mm(value: number, min: number, max: number) {
        const rounded = Number.isFinite(value) ? Math.round(value) : 38
        return Math.min(max, Math.max(min, rounded)) / 1000
    }
    return {
        width, depth, height, type: item.type, inset: item.type !== 'kitchen_cabinet_base',
        radius: mm(profile.radius, 6, limits.radius), thickness: mm(profile.thickness, 18, limits.thickness),
        arched: profile.arched === true,
    }
}

export type CounterDimensions = NonNullable<ReturnType<typeof counterDimensions>>
