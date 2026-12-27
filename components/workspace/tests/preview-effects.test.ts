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
    const attachments = render.mock.calls.map(([world]) => world.material?.uniforms?.image?.value)
        .filter(Boolean)
    const beauty = attachments.find(texture => texture.name === 'RoomSketch.Beauty')
    expect(beauty.image.width).toBe(800)
    pipeline.standby()
    pipeline.standby()
    expect(beauty.image.width).toBe(1)
    render.mockClear()
    pipeline.render(camera,{...visualDefaults,ao:false,bloom:0},true,()=>false)
    expect(beauty.image.width).toBe(800)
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

test('multi-floor Balanced reduces pixel cost only in motion', () => {
    const moving = effectBudget(1920,1080,false,true,true)
    expect(moving.width * moving.height).toBeLessThan(1052000)
    expect(effectBudget(1920,1080,false,false,true)).toEqual({width:1920,height:1080,taps:8})
    expect(effectBudget(1920,1080,true,true,true)).toEqual(effectBudget(1920,1080,true,true))
})
