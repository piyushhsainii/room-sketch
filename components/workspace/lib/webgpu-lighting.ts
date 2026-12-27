import { Vector3, Vector4 } from 'three'
import { RectAreaLightNode, type Node, type NodeBuilder, type NodeFrame, type WebGPURenderer } from 'three/webgpu'
import { mix, normalWorld, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl'
import type { ao } from 'three/addons/tsl/display/GTAONode.js'
import { WindowAreaLight } from './daylight'
import type { LightContainment } from './lights/light-containment'

/** This module is imported only by the lazy WebGPU entry point. */
class WindowLightNode extends RectAreaLightNode {
    private readonly lower = uniform(new Vector3())
    private readonly upper = uniform(new Vector3())
    private readonly plane = uniform(new Vector3())
    private readonly bounce = uniform(new Vector4())
    private readonly gradient = { x: uniform(new Vector3()), y: uniform(new Vector3()), z: uniform(new Vector3()) }
    private readonly visibility = uniform(new Vector4())
    private readonly center = uniform(new Vector3())

    override update(frame: NodeFrame) {
        const result = super.update(frame)
        const light = this.light!
        const { bounds, heights, plane } = light.userData.fixtureContainment as LightContainment
        this.lower.value.set(bounds[0], heights[0], bounds[2])
        this.upper.value.set(bounds[1], heights[1], bounds[3])
        this.plane.value.fromArray(plane)
        this.center.value.setFromMatrixPosition(light.matrixWorld)
        const tint = light.userData.bounce
        if (tint) this.bounce.value.set(tint.r, tint.g, tint.b, light.userData.decay)
        else this.bounce.value.set(0, 0, 0, 0)
        for (const axis of ['x', 'y', 'z'] as const) {
            const coefficient = tint && light.userData.gradient?.[axis]
            if (coefficient) this.gradient[axis].value.set(coefficient.r, coefficient.g, coefficient.b)
            else this.gradient[axis].value.setScalar(0)
        }
        if (light.userData.visibility) this.visibility.value.copy(light.userData.visibility)
        else this.visibility.value.setScalar(1)
        return result
    }

    override setupDirectRectArea(builder: NodeBuilder) {
        const data = super.setupDirectRectArea(builder)!
        const p = positionWorld
        const inside = p.x.greaterThanEqual(this.lower.x).and(p.x.lessThanEqual(this.upper.x))
            .and(p.y.greaterThanEqual(this.lower.y)).and(p.y.lessThanEqual(this.upper.y))
            .and(p.z.greaterThanEqual(this.lower.z)).and(p.z.lessThanEqual(this.upper.z))
            .and(vec3(p.x, p.z, 1).dot(this.plane).greaterThanEqual(0))
        const lightColor = (data.lightColor as Node<'vec3'>).mul(inside.select(1, 0))
        const uv = p.xz.sub(this.lower.xz).div(this.upper.xz.sub(this.lower.xz).max(.001)).sub(.2).div(.6).saturate()
        const grid = this.visibility
        const scale = mix(mix(grid.x, grid.y, uv.x), mix(grid.z, grid.w, uv.x), uv.y)
        const delta = p.sub(this.center)
        const falloff = scale.div(delta.dot(delta).mul(this.bounce.w).add(1))
        // PhysicalLightingModel multiplies irradiance by the Lambert factor 1/PI.
        const irradiance = builder.getContext().irradiance as Node<'vec3'>
        const indirect = this.bounce.xyz.add(this.gradient.x.mul(normalWorld.x))
            .add(this.gradient.y.mul(normalWorld.y)).add(this.gradient.z.mul(normalWorld.z))
        irradiance.addAssign(lightColor.mul(indirect).mul(falloff).mul(Math.PI))
        return { ...data, lightColor }
    }
}

export function installDaylightNodes(renderer: WebGPURenderer) {
    renderer.library.addLight(WindowLightNode, WindowAreaLight)
}

export function configureGTAO(node: ReturnType<typeof ao>, moving: boolean) {
    node.resolutionScale = .5
    node.radius.value = .24
    node.thickness.value = .14
    node.samples.value = moving ? 4 : 8
}

export function applyAmbientOcclusion(color: Node<'vec3'>, visibility: Node<'float'>) {
    const luminance = color.dot(vec3(.2126, .7152, .0722))
    const influence = smoothstep(.18, .95, luminance).oneMinus().mul(.7)
    return color.mul(visibility.oneMinus().mul(influence).oneMinus())
}
