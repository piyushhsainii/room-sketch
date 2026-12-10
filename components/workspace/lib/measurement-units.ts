export const DISPLAY_UNITS = ['m', 'cm', 'mm', 'ft-in'] as const
export type DisplayUnit = typeof DISPLAY_UNITS[number]
export const DISPLAY_UNIT_LABELS: Record<DisplayUnit, string> = {
    m: 'Metres', cm: 'Centimetres', mm: 'Millimetres', 'ft-in': 'Feet / inches',
}
export function isDisplayUnit(value: unknown): value is DisplayUnit {
    return DISPLAY_UNITS.includes(value as DisplayUnit)
}

/** Presentation only: geometry, numeric inputs and snapping remain in metres. */
export function formatLength(metres: number, unit: DisplayUnit = 'm'): string {
    if (!Number.isFinite(metres)) return '—'
    const sign = metres < 0 ? '−' : ''
    const value = Math.abs(metres)
    switch (unit) {
        case 'cm': return `${sign}${Number((value * 100).toFixed(1))} cm`
        case 'mm': return `${sign}${Math.round(value * 1000)} mm`
        case 'ft-in': {
            // Round total inches first so 11.99 inches carries into the next foot.
            const eighths = Math.round(value / 0.0254 * 8)
            const feet = Math.floor(eighths / 96)
            const inches = (eighths % 96) / 8
            return `${sign}${feet}′ ${inches}″`
        }
        default: return `${sign}${value.toFixed(2)} m`
    }
}
