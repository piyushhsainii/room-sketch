import { PX_PER_M } from './constants'

export function fitPlan(points: readonly { x: number; z: number }[], width: number, height: number) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const { x, z } of points) {
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, z)
        bottom = Math.max(bottom, z)
    }
    if (left === Infinity) return { zoom: 1, pan: { x: 40, y: 40 } }
    const padding = Math.min(40, width / 4, height / 4)
    const scale = Math.min(
        Math.max(1, width - 2 * padding) / (right - left || 1),
        Math.max(1, height - 2 * padding) / (bottom - top || 1),
    )
    return {
        zoom: scale / PX_PER_M,
        pan: { x: (width - (left + right) * scale) / 2, y: (height - (top + bottom) * scale) / 2 },
    }
}
