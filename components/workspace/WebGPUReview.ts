import { Color, DirectionalLight, Mesh, RGFormat, Scene } from 'three'
import { SunShadowCache } from './lib/sun-shadow-cache'
import { overviewWalls } from './lib/overview-walls'
import { interiorView } from './lib/window-distance'
import { ACESFilmicToneMapping, RectAreaLightNode, MeshBasicNodeMaterial, RenderPipeline, WebGPURenderer } from 'three/webgpu'
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js'
import { float, mrt, reflector, normalView, output, pass, metalness, roughness, rtt, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { applyAmbientOcclusion, configureGTAO, installDaylightNodes } from './lib/webgpu-lighting'
import { roomProbe, type ProbeFloor } from './lib/room-probe'
import { grades, type VisualSettings } from './hooks/useVisualSettings'
import type { Scene3DHandle } from './3DScene'

import type { SceneQuality } from './hooks/useSceneQuality'

export type GPUFrame = (settings: VisualSettings, capture?: boolean, moving?: boolean, quality?: SceneQuality, batchWalls?: boolean) => void

export async function drawWebGPUReview(canvas: HTMLCanvasElement, source: ReturnType<Scene3DHandle['pathTracingSource']>, onDeviceLost: () => void, invalidate: () => void, floor: () => ProbeFloor) {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) throw new Error('A WebGPU adapter could not be initialized.')
    const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] })
    const renderer = new WebGPURenderer({ canvas, device, antialias: false })
    const cleanup: Array<() => void> = []
    function dispose() {
        try {
            for (const release of cleanup) release()
            renderer.dispose()
        } finally { device.destroy() }
    }
    renderer.onDeviceLost = onDeviceLost
    try {
        await renderer.init()
        if (!('isWebGPUBackend' in renderer.backend)) throw new Error('A WebGPU adapter could not be initialized.')
        RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init())
        installDaylightNodes(renderer)
        const { world } = source
        const camera = source.camera.clone()
        const silver = new MeshBasicNodeMaterial()
        const mirror = new Mesh(undefined, silver)
        const emptyGeometry = mirror.geometry
        const reflection = reflector({ target: mirror, resolutionScale: .5, bounces: false })
        silver.colorNode = reflection.rgb.mul(.9)
        mirror.matrixAutoUpdate = false
        cleanup.push(() => reflection.dispose(), () => silver.dispose(), () => emptyGeometry.dispose())
        const scene = new Scene()
        const sun = new SunShadowCache()
        cleanup.push(() => sun.dispose())
        let probe: ReturnType<typeof roomProbe> | undefined
        cleanup.push(() => probe?.dispose())
        const neutral = new Color('#efefec')
        renderer.toneMapping = ACESFilmicToneMapping
        renderer.shadowMap.enabled = true
        // Balanced and Performance never sample the surface attachment.
        // Recreate the graph only when entering or leaving screen-space reflections.
        function createGraph(withSSR: boolean) {
            const pipeline = new RenderPipeline(renderer)
            const beauty = pass(scene, camera)
            beauty.setMRT(withSSR ? mrt({ output, normal: normalView, surface: vec4(metalness, roughness, 0, 1) }) : mrt({ output, normal: normalView }))
            const color = beauty.getTextureNode('output')
            const depth = beauty.getTextureNode('depth')
            const normal = beauty.getTextureNode('normal')
            const occlusion = ao(depth, normal, camera)
            function createReflections() {
                // Only R and G are consumed. Keep both half floats at full precision.
                beauty.getTexture('surface').format = RGFormat
                const surface = beauty.getTextureNode('surface')
                // Empty MRT pixels have zero roughness, which otherwise requests a
                // glossy ray for the entire backdrop. Keep transparent geometry that
                // wrote a normal without writing depth.
                const reflectivity = surface.r.max(surface.g.oneMinus().pow(4).mul(.22))
                const covered = normal.rgb.dot(normal.rgb).greaterThan(0)
                const node = ssr(color, depth, normal, covered.select(reflectivity, 0), surface.g, camera)
                node.resolutionScale = .5
                return node
            }
            const reflections = withSSR ? createReflections() : undefined
            const glow = bloom(color, .08, .4, 1)
            const balance = uniform(new Color())
            const contrast = uniform(1)
            const saturation = uniform(1)
            let activeGraph = ''
            function createMeter() {
                let sum = float(0).add(0)
                for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
                    const pixel = color.sample(vec2((x + .5)/4, (y + .5)/4))
                    sum = sum.add(pixel.rgb.dot(vec3(.2126, .7152, .0722)).clamp(.04, 2).log())
                }
                const gain = float(.32).div(sum.div(16).exp()).pow(.33).clamp(.78, 1.35)
                return rtt(vec4(vec3(gain), 1), 1, 1)
            }
            let meter: ReturnType<typeof createMeter> | undefined
            function configure(useAO: boolean, useBloom: boolean, automatic: boolean) {
                const key = [useAO, useBloom, automatic].join(',')
                if (activeGraph === key) return
                activeGraph = key
                // Disconnect inactive passes so the node scheduler skips them.
                let lit = color.rgb
                if (useAO) lit = applyAmbientOcclusion(lit, occlusion.getTextureNode().r)
                if (reflections) {
                    const reflected = reflections.getTextureNode()
                    lit = lit.add(reflected.rgb.mul(reflected.a))
                }
                if (useBloom) lit = lit.add(glow.rgb)
                if (automatic) {
                    meter ??= createMeter()
                    lit = lit.mul(meter.r)
                }
                lit = lit.mul(balance)
                const grey = lit.dot(vec3(.2126, .7152, .0722))
                pipeline.outputNode = vec4(lit.sub(grey).mul(saturation).add(grey).sub(.18).mul(contrast).add(.18).max(0), 1)
                pipeline.needsUpdate = true
            }
            return {pipeline, configure, balance, contrast, saturation, glow, occlusion, withSSR, dispose() {
                pipeline.dispose()
                meter?.renderTarget?.dispose()
                reflections?.dispose()
                occlusion.dispose()
                glow.dispose()
                beauty.dispose()
            }}
        }
        let graph: ReturnType<typeof createGraph> | undefined
        cleanup.push(() => graph?.dispose())
        let overview: ReturnType<typeof overviewWalls> | undefined
        cleanup.push(() => overview?.dispose())
        function render(settings: VisualSettings, capture = false, moving = false, quality: SceneQuality = 'balanced', batchWalls = false) {
            if (batchWalls && !settings.probes &&
                source.model && source.model.children.filter(group => group.visible && group.userData.workspaceFloorId).length > 1) {
                // Keep one set of render objects across drag and settle.
                // Picking sees restored originals and export bypasses the batch.
                if (capture) return draw(settings, capture, moving, quality)
                overview ??= overviewWalls(world, source.model)
                return overview.draw(() => draw(settings, capture, moving, quality))
            }
            if (overview) { overview.dispose(); overview = undefined }
            draw(settings, capture, moving, quality)
        }
        function draw(settings: VisualSettings, capture: boolean, moving: boolean, quality: SceneQuality) {
            camera.copy(source.camera, false)
            const high = quality === 'high'
            const low = quality === 'performance'
            const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight)
            if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
            // Borrow live objects without reparenting them. R3F owns selection, transforms and undo.
            scene.children.length = 0
            for (const child of world.children) {
                if (child.userData.windowDistance) {
                    child.visible = interiorView(child.userData.windowDistance, camera)
                    if (child.visible) scene.children.push(child)
                    continue
                }
                if (child instanceof DirectionalLight && child.castShadow) {
                    scene.children.push(sun.sync(world, child))
                    continue
                }
                if (child.userData.previewMirror && child.visible && child instanceof Mesh && settings.mirrors && !low) {
                    mirror.geometry = child.geometry
                    mirror.matrix.copy(child.matrix)
                    mirror.matrixWorldNeedsUpdate = true
                    const refined = high && !moving
                    reflection.reflector.resolutionScale = Math.min(moving ? .25 : refined ? .75 : .5,
                        (refined ? 1280 : 768) / Math.max(width, height))
                    scene.children.push(mirror)
                }
                if (child === source.model || child === source.stage || child.userData.overviewBatch || 'isLight' in child ||
                    (!capture && (child.type === 'Box3Helper' || 'isTransformControlsRoot' in child))) scene.children.push(child)
            }
            scene.background = world.background instanceof Color ? world.background : neutral
            scene.fog = world.fog
            if (settings.probes && high) {
                probe ??= roomProbe(renderer, world, invalidate)
                scene.environment = probe.update(scene, camera, floor(), moving)
                scene.environmentIntensity = .35
            } else if (probe) {
                scene.environment = null
                probe.dispose()
                probe = undefined
            }
            const withSSR = settings.mirrors && high
            if (graph?.withSSR !== withSSR) {
                graph?.dispose()
                graph = undefined
                graph = createGraph(withSSR)
            }
            const { pipeline, configure, balance, contrast, saturation, glow, occlusion } = graph
            const [r,g,b,c,s] = grades[settings.grade]
            balance.value.setRGB(r,g,b)
            contrast.value = c
            saturation.value = s
            configure(settings.ao && !low, settings.bloom > 0 && !low, settings.autoExposure && !low)
            configureGTAO(occlusion, moving)
            glow.strength.value = settings.bloom
            renderer.toneMappingExposure = settings.exposure
            pipeline.render()
        }
        return { render, dispose }
    } catch (error) {
        dispose()
        throw error
    }
}
