import type { PerspectiveCamera } from 'three'
import type { CameraView } from './camera'

export type CameraLens = {
    focalMm?: number
    level?: boolean
    shift?: number
    focusM?: number
}

function clamp(value: number | undefined, low: number, high: number) {
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.max(low, Math.min(high, value)) : undefined
}

export function normalizeLens(lens?: CameraLens): CameraLens {
    const focalMm = clamp(lens?.focalMm, 12, 120)
    const shift = clamp(lens?.shift, -.45, .45)
    const focusM = clamp(lens?.focusM, .2, 50)
    return {
        ...(focalMm && { focalMm }),
        ...(lens?.level === true && { level: true, shift: shift ?? 0 }),
        ...(focusM && { focusM }),
    }
}

// A 36 mm wide sensor gives the same horizontal field of view at every aspect.
export function applyLens(camera: PerspectiveCamera, value?: CameraLens) {
    const lens = normalizeLens(value)
    camera.userData.roomSketchLens = lens
    camera.fov = lens.focalMm
        ? 360 / Math.PI * Math.atan(18 / (lens.focalMm * camera.aspect)) : 45
    camera.near = lens.level || lens.focalMm ? .035 : .1
    camera.clearViewOffset()
    if (lens.level && lens.shift) {
        camera.setViewOffset(camera.aspect, 1, 0, -lens.shift, camera.aspect, 1)
    }
}

export function applyPose(camera: PerspectiveCamera, view: Pick<CameraView, 'position' | 'target' | 'lens'>) {
    camera.position.fromArray(view.position)
    const [x, y, z] = view.target
    camera.lookAt(x, view.lens?.level ? camera.position.y : y, z)
    applyLens(camera, view.lens)
    camera.updateMatrixWorld(true)
}

export type FrameShape = 'landscape' | 'portrait' | 'square' | 'current'
export function imageSize(edge: number, shape: FrameShape, aspect: number) {
    const ratio = shape === 'current' ? aspect : shape === 'square' ? 1 : shape === 'portrait' ? 9 / 16 : 16 / 9
    return {
        width: Math.max(1, Math.round(edge * Math.min(1, ratio))),
        height: Math.max(1, Math.round(edge / Math.max(1, ratio))),
    }
}

export function cropFrame(width: number, height: number, liveAspect: number) {
    const fullWidth = Math.max(width, height * liveAspect)
    const fullHeight = Math.max(height, width / liveAspect)
    return { fullWidth, fullHeight, x: (fullWidth - width) / 2, y: (fullHeight - height) / 2 }
}

export function frameTile(camera: PerspectiveCamera, frame: ReturnType<typeof cropFrame>,
    x: number, y: number, width: number, height: number) {
    const lens = normalizeLens(camera.userData.roomSketchLens)
    camera.setViewOffset(frame.fullWidth, frame.fullHeight, frame.x + x,
        frame.y + y - (lens.shift ?? 0) * frame.fullHeight, width, height)
}

export function imageTiles(width: number, height: number, edge: number) {
    const tiles = []
    for (let y = 0; y < height; y += edge) {
        for (let x = 0; x < width; x += edge) {
            tiles.push({ x, y, width: Math.min(width - x, edge), height: Math.min(height - y, edge) })
        }
    }
    return tiles
}
