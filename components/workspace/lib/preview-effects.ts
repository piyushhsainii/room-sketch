import * as T from 'three'
import { grades, type VisualSettings } from '../hooks/useVisualSettings'
import { bloomFragment, gradeFragment, meterFragment, occlusionFragment, screenVertex } from './preview-shaders'

export function effectBudget(width: number, height: number, high: boolean, moving: boolean) {
    const pixels = moving ? 1_500_000 : high ? 5_000_000 : 3_000_000
    const scale = Math.min(1, Math.sqrt(pixels / Math.max(1, width * height)))
    return {
        width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)),
        taps: moving ? 4 : high ? 12 : 8,
    }
}

export function createEffects(gl: T.WebGLRenderer, scene: T.Scene, high: boolean) {
    const depth = new T.DepthTexture(1,1)
    depth.format = T.DepthStencilFormat
    depth.type = T.UnsignedInt248Type
    const beauty = new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType, stencilBuffer: true, depthTexture: depth,
        samples: high ? Math.min(2, gl.capabilities.maxSamples) : 0,
    })
    beauty.texture.name = 'RoomSketch.Beauty'
    const ao = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
    const glow = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
    const meters = [glow.clone(),glow.clone()]
    let index = 0, lastMeter = -Infinity
    const camera = new T.OrthographicCamera()
    const size = new T.Vector2()
    const u = {
        image: {value: beauty.texture}, depthMap: {value: depth},
        inverseProjection: {value: new T.Matrix4()}, aspect: {value: 1}, projectionY: {value: 1}, taps: {value: 8},
        pixel: {value: new T.Vector2()}, blurPixel: {value: new T.Vector2()},
        smoothEdges: {value:false}, depthAware: {value:false},
        occlusion: {value: ao.texture}, highlights: {value: glow.texture}, meter: {value: meters[0].texture},
        previousMeter: {value: meters[1].texture}, blendWeight: {value: 1},
        exposure: {value: 1}, bloom: {value: 0}, automatic: {value: false}, useAO: {value: true},
        contrast: {value: 1}, saturation: {value: 1}, balance: {value: new T.Vector3()},
    }
    function pass(fragmentShader: string) {
        return new T.ShaderMaterial({vertexShader: screenVertex, fragmentShader, uniforms:u,
            toneMapped: false, depthTest: false, depthWrite: false})
    }
    const composite = pass(gradeFragment), shade = pass(occlusionFragment)
    const extract = pass(bloomFragment), measure = pass(meterFragment)
    const quad = new T.Mesh(new T.PlaneGeometry(2,2), composite)
    quad.frustumCulled = false
    function draw(target: T.WebGLRenderTarget | null, material: T.ShaderMaterial) {
        quad.material = material
        gl.setRenderTarget(target)
        gl.render(quad, camera)
    }
    return {
        render(view: T.Camera, settings: VisualSettings, moving: boolean, busy: () => boolean, capture = false) {
            const output = gl.getRenderTarget()
            gl.getDrawingBufferSize(size)
            const {width, height, taps} = effectBudget(output?.width ?? size.x, output?.height ?? size.y, high, moving)
            beauty.setSize(width, height)
            try {
                gl.setRenderTarget(beauty)
                gl.render(scene, view)
                if (busy()) return
                u.pixel.value.set(1/width, 1/height)
                u.smoothEdges.value = !high && !moving
                u.depthAware.value = high && !moving
                u.useAO.value = settings.ao
                if (settings.ao) {
                    ao.setSize(Math.ceil(width/2), Math.ceil(height/2))
                    u.inverseProjection.value.copy(view.projectionMatrixInverse)
                    u.aspect.value = height / width
                    u.projectionY.value = view.projectionMatrix.elements[5]
                    u.taps.value = taps
                    draw(ao, shade)
                }
                u.bloom.value = moving && !high ? 0 : settings.bloom
                if (u.bloom.value > 0) {
                    glow.setSize(Math.ceil(width/4), Math.ceil(height/4))
                    u.blurPixel.value.set(1.5/glow.width, 1.5/glow.height)
                    draw(glow, extract)
                }
                u.automatic.value = settings.autoExposure
                if (settings.autoExposure) {
                    const now = performance.now()
                    const next = 1-index
                    // Keep separate camera captures out of the viewport's history.
                    u.blendWeight.value = capture ? 1 : 1-Math.exp(-(now-lastMeter)/120)
                    u.previousMeter.value = meters[index].texture
                    draw(meters[next], measure)
                    u.meter.value = meters[next].texture
                    if (!capture) { index = next; lastMeter = now }
                } else lastMeter = -Infinity
                const [r,g,b,contrast,saturation] = grades[settings.grade]
                u.balance.value.set(r,g,b)
                u.contrast.value = contrast
                u.saturation.value = saturation
                u.exposure.value = settings.exposure / gl.toneMappingExposure
                draw(output, composite)
            } finally {
                gl.setRenderTarget(output)
            }
        },
        dispose() {
            for (const resource of [beauty, ao, glow, ...meters, quad.geometry, composite, shade, extract, measure]) resource.dispose()
        },
    }
}
