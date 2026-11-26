import { FURNITURE_COLORS, PLAN_FURNITURE_FALLBACK, PLAN_FURNITURE_SELECTED } from '../lib/furniture-constants'

function channels(color: string) {
    return color.startsWith('#')
        ? color.slice(1).match(/../g)!.map(channel => parseInt(channel, 16))
        : color.match(/[\d.]+/g)!.map(Number)
}

function luminance(rgb: number[]) {
    const [r, g, b] = rgb.map(channel => {
        const encoded = channel / 255
        return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

test.each(Object.entries({ ...FURNITURE_COLORS, fallback: PLAN_FURNITURE_FALLBACK, selected: PLAN_FURNITURE_SELECTED }))(
    '%s has at least 3:1 fill contrast over plan and room backgrounds',
    (_type, color) => {
        const foreground = channels(color)
        const opacity = foreground[3] ?? 1
        for (const background of ['#FAFAF8', '#ECECED']) {
            const base = channels(background)
            const composite = base.map((value, index) => value * (1 - opacity) + foreground[index] * opacity)
            const a = luminance(base), b = luminance(composite)
            expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(3)
        }
    },
)
