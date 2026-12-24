import { PerspectiveCamera, Scene, WebGLRenderTarget, type Vector2, type WebGLRenderer } from 'three'
import { parseSettings, visualDefaults } from '../hooks/useVisualSettings'
import { createEffects, effectBudget } from '../lib/preview-effects'

test('damaged or out-of-range local preferences never become shader inputs', () => {
    for (const value of ['null', 'broken', '{"grade":"__proto__","mirrors":7}']) {
        expect(parseSettings(value)).toEqual(visualDefaults)
    }
    expect(parseSettings('{"exposure":10,"bloom":-1,"grade":"Warm","ao":false}'))
        .toMatchObject({exposure:2, bloom:0, grade:'Warm', ao:false})
})

test('motion limits internal pixels and taps without upscaling small views', () => {
    expect(effectBudget(900,620,false,false)).toEqual({width:900,height:620,taps:8})
    const moving = effectBudget(3840,2160,true,true)
    const settled = effectBudget(3840,2160,true,false)
    expect(moving.width * moving.height).toBeLessThan(1_502_000)
    expect(moving.width / moving.height).toBeCloseTo(16/9,2)
    expect(moving.taps).toBeLessThan(settled.taps)
    expect(moving.width).toBeLessThan(settled.width)
})

test('effects use one scene draw, restore capture targets and skip disabled passes', () => {
    const scene = new Scene(), camera = new PerspectiveCamera()
    const output = new WebGLRenderTarget(800, 600)
    let target = output
    const render = jest.fn()
    const gl = {
        render, getRenderTarget: () => target, setRenderTarget: (next: WebGLRenderTarget) => { target = next },
        capabilities: {maxSamples:4}, toneMappingExposure:1.04,
        getDrawingBufferSize: (v: Vector2) => v.set(1200,900),
    } as unknown as WebGLRenderer
    const pipeline = createEffects(gl,scene,true)
    pipeline.render(camera,{...visualDefaults,autoExposure:true},false,()=>false)
    expect(render).toHaveBeenCalledTimes(5)
    expect(render.mock.calls.filter(([world])=>world===scene)).toHaveLength(1)
    expect(target).toBe(output)
    render.mockClear()
    pipeline.render(camera,{...visualDefaults,ao:false,bloom:0},true,()=>false)
    expect(render).toHaveBeenCalledTimes(2)
    render.mockClear()
    pipeline.render(camera,visualDefaults,false,()=>true)
    expect(render).toHaveBeenCalledTimes(1)
    expect(target).toBe(output)
    render.mockImplementationOnce(()=>{throw new Error('lost')})
    expect(()=>pipeline.render(camera,visualDefaults,false,()=>false)).toThrow('lost')
    expect(target).toBe(output)
    pipeline.dispose()
    output.dispose()
})
