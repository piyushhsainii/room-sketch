import { Color, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget, type Mesh } from 'three'
import { selectViewMirror } from '../MirrorLighting'
import type { CameraView } from './camera'
import type { VisualSettings } from '../hooks/useVisualSettings'
import { cropFrame, frameTile, imageTiles, normalizeLens } from './camera-lens'
import { createEffects } from './preview-effects'

export type PresentationOptions = {
    width: number
    height: number
    view?: CameraView
    transparent: boolean
    settings: VisualSettings
    signal: AbortSignal
    onProgress: (done: number, total: number) => void
}

export function downloadPNG(blob: Blob, name: string) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name + '.png'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function exportPresentation(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera,
    stage: Mesh | null, options: PresentationOptions, stale: () => boolean) {
    const { width, height, signal, transparent, settings } = options
    function checkpoint() {
        signal.throwIfAborted()
        if (stale()) throw new Error('The scene changed or is loading. Retry when it settles.')
        if (gl.getContext().isContextLost()) throw new Error('Graphics device unavailable. Retry after recovery.')
    }
    checkpoint()
    if (![width,height].every(v => Number.isInteger(v) && v > 0 && v <= 3840) || width * height > 9_000_000)
        throw new Error('Choose a smaller frame.')
    if (!gl.extensions.has('EXT_color_buffer_float') || gl.capabilities.maxTextureSize < 704)
        throw new Error('Presentation rendering needs floating-point textures on this device.')

    // One fixed-size padded tile keeps AO, focus and bloom kernels independent
    // of the viewport. Even the last tile has the same sampling grid.
    const edge = 512, pad = 96, span = edge + pad * 2
    const frame = cropFrame(width, height, camera.aspect)
    const tiles = imageTiles(width, height, edge)
    const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height) : document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (!context) throw new Error('Image allocation failed. Choose a smaller frame.')
    const target = new WebGLRenderTarget(span, span, { depthBuffer: false })
    const pixels = new Uint8Array(edge * edge * 4)
    const outputTile = context.createImageData(edge, edge)
    const effects = createEffects(gl, scene, true, { transparent, focusM: normalizeLens(camera.userData.roomSketchLens).focusM })
    const clear = new Color()

    function draw() {
        checkpoint()
        const previous = gl.getRenderTarget()
        const background = scene.background
        const alpha = gl.getClearAlpha()
        gl.getClearColor(clear)
        const hidden = scene.children.filter(node => node.visible && (node.userData.workspaceTransformGuide ||
            transparent && (node === stage || node.userData.presentationSky)))
        try {
            for (const node of hidden) node.visible = false
            if (transparent) {
                scene.background = null
                gl.setClearColor(0, 0)
            }
            camera.updateMatrixWorld(true)
            selectViewMirror(scene, camera)
            gl.setRenderTarget(target)
            effects.render(camera, settings, false, stale, true)
            checkpoint()
        } finally {
            gl.setRenderTarget(previous)
            gl.setClearColor(clear, alpha)
            scene.background = background
            for (const node of hidden) node.visible = true
        }
    }

    try {
        if (settings.autoExposure) {
            // Meter the entire crop once, then retain this gain across tiles.
            frameTile(camera, frame, 0, 0, width, height)
            draw()
        }
        options.onProgress(0, tiles.length)
        let done = 0
        for (const tile of tiles) {
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
            frameTile(camera, frame, tile.x - pad, tile.y - pad, span, span)
            draw()
            await gl.readRenderTargetPixelsAsync(target, pad, pad, edge, edge, pixels)
            checkpoint()
            const stride = edge * 4
            for (let row = 0; row < tile.height; row++) {
                const source = (edge - 1 - row) * stride
                outputTile.data.set(pixels.subarray(source, source + stride), row * stride)
            }
            context.putImageData(outputTile, tile.x, tile.y, 0, 0, tile.width, tile.height)
            options.onProgress(++done, tiles.length)
        }
        const blob = 'convertToBlob' in canvas
            ? await canvas.convertToBlob({ type: 'image/png' })
            : await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
        checkpoint()
        if (!blob) throw new Error('The browser could not encode this PNG. Try a smaller frame.')
        return blob
    } finally {
        target.dispose()
        effects.dispose()
        canvas.width = canvas.height = 1
    }
}
