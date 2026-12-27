import { Vector4, ShaderChunk, type Camera, type Material, type Object3D, type WebGLRenderer } from 'three'
import { UNCONTAINED, type LightContainment } from './light-containment'

const declarations = `
varying vec3 vFixtureWorldPosition;
bool fixtureVisibility(vec3 p, vec4 b, vec4 h, vec4 wall) {
    return all(greaterThanEqual(p,vec3(b.x,h.x,b.z)))
        && all(lessThanEqual(p,vec3(b.y,h.y,b.w)))
        && dot(wall.xyz,vec3(p.x,p.z,1.0)) >= 0.0;
}
#if NUM_POINT_LIGHTS > 0
uniform vec4 fixturePointBounds[NUM_POINT_LIGHTS];
uniform vec4 fixturePointHeights[NUM_POINT_LIGHTS];
uniform vec4 fixturePointPlanes[NUM_POINT_LIGHTS];
#endif
#if NUM_SPOT_LIGHTS > 0
uniform vec4 fixtureSpotBounds[NUM_SPOT_LIGHTS];
uniform vec4 fixtureSpotHeights[NUM_SPOT_LIGHTS];
uniform vec4 fixtureSpotPlanes[NUM_SPOT_LIGHTS];
#endif
#if NUM_RECT_AREA_LIGHTS > 0
uniform vec4 fixtureAreaBounds[NUM_RECT_AREA_LIGHTS];
uniform vec4 fixtureAreaHeights[NUM_RECT_AREA_LIGHTS];
uniform vec4 fixtureAreaPlanes[NUM_RECT_AREA_LIGHTS];
uniform vec4 windowBounce[NUM_RECT_AREA_LIGHTS];
uniform vec4 windowGradientX[NUM_RECT_AREA_LIGHTS];
uniform vec4 windowGradientY[NUM_RECT_AREA_LIGHTS];
uniform vec4 windowGradientZ[NUM_RECT_AREA_LIGHTS];
uniform vec4 windowVisibility[NUM_RECT_AREA_LIGHTS];
#endif
`

export function containmentLightingChunk() {
    let chunk = ShaderChunk.lights_fragment_begin
    for (const [kind, prefix] of [['Point', 'point'], ['Spot', 'spot']]) {
        const line = `get${kind}LightInfo( ${prefix}Light, geometryPosition, directLight );`
        if (!chunk.includes(line)) throw new Error('Three light shader changed; update fixture containment')
        const start = chunk.indexOf(line)
        const direct = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
        const end = chunk.indexOf(direct, start) + direct.length
        if (end < direct.length) throw new Error('Three direct lighting hook changed')
        // Reject before attenuation, shadows and BRDF evaluation. In a many-room
        // scene most light/fragment pairs can skip that more expensive work.
        chunk = chunk.slice(0, start) + `if (fixtureVisibility(vFixtureWorldPosition, fixture${kind}Bounds[ i ], fixture${kind}Heights[ i ], fixture${kind}Planes[ i ])) {\n`
            + chunk.slice(start, end) + '\n}\n' + chunk.slice(end)
    }
    const area = 'RE_Direct_RectArea( rectAreaLight,'
    if (!chunk.includes(area)) throw new Error('Three area lighting hook changed')
    const start = chunk.indexOf(area)
    const end = chunk.indexOf(';',start)+1
    return chunk.slice(0,start) + `
        if (fixtureVisibility(vFixtureWorldPosition, fixtureAreaBounds[ i ], fixtureAreaHeights[ i ], fixtureAreaPlanes[ i ])) {
            ${chunk.slice(start,end)}
            if (windowBounce[ i ].w > 0.0) {
                vec3 offset = rectAreaLight.position - geometryPosition;
                float falloff = 1.0 / (1.0 + dot(offset, offset) * windowBounce[ i ].w);
                vec4 bounds = fixtureAreaBounds[ i ];
                vec2 fraction = (vFixtureWorldPosition.xz - bounds.xz) / max(bounds.yw - bounds.xz, vec2(.001));
                vec2 gridUV = clamp((fraction - .2) / .6, 0., 1.);
                vec4 visibility = windowVisibility[ i ];
                float fill = mix(mix(visibility.x, visibility.y, gridUV.x), mix(visibility.z, visibility.w, gridUV.x), gridUV.y);
                vec3 n = inverseTransformDirection(geometryNormal, viewMatrix);
                vec3 indirect = windowBounce[ i ].rgb + n.x * windowGradientX[ i ].rgb
                    + n.y * windowGradientY[ i ].rgb + n.z * windowGradientZ[ i ].rgb;
                reflectedLight.indirectDiffuse += material.diffuseColor * rectAreaLight.color * indirect * falloff * fill;
            }
        }
    ` + chunk.slice(end)
}

/** One uniform bank per Canvas. No global ShaderChunk mutation, shadow passes,
 * material duplication or program variants for room edits/power changes. */
export class FixtureContainmentRuntime {
    private materials = new WeakSet<Material>()
    readonly uniforms = {
        windowBounce: { value: [] as Vector4[] },
        windowGradientX: { value: [] as Vector4[] },
        windowGradientY: { value: [] as Vector4[] },
        windowGradientZ: { value: [] as Vector4[] },
        windowVisibility: { value: [] as Vector4[] },
        fixturePointBounds: { value: [] as Vector4[] }, fixturePointHeights: { value: [] as Vector4[] }, fixturePointPlanes: { value: [] as Vector4[] },
        fixtureSpotBounds: { value: [] as Vector4[] }, fixtureSpotHeights: { value: [] as Vector4[] }, fixtureSpotPlanes: { value: [] as Vector4[] },
        fixtureAreaBounds: { value: [] as Vector4[] }, fixtureAreaHeights: { value: [] as Vector4[] }, fixtureAreaPlanes: { value: [] as Vector4[] },
    }
    prepare(root: Object3D) {
        root.traverse(object => {
            if (!('material' in object)) return
            const value = object.material as Material | Material[]
            if (Array.isArray(value)) {
                for (const material of value) this.prepareMaterial(material)
            } else this.prepareMaterial(value)
        })
    }
    private prepareMaterial(material: Material) {
        if (!material || this.materials.has(material) || !['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshToonMaterial'].includes(material.type)) return
        this.materials.add(material)
        const before = material.onBeforeCompile, key = material.customProgramCacheKey()
        material.onBeforeCompile = (shader, renderer: WebGLRenderer) => {
            before.call(material, shader, renderer)
            Object.assign(shader.uniforms, this.uniforms)
            // Compute once per vertex, including instanced/batched furniture,
            // instead of a matrix multiply for every shaded pixel.
            shader.vertexShader = 'varying vec3 vFixtureWorldPosition;\n' + shader.vertexShader.replace('#include <project_vertex>', `
                #include <project_vertex>
                vec4 fixtureWorld = vec4(transformed, 1.0);
                #ifdef USE_BATCHING
                    fixtureWorld = batchingMatrix * fixtureWorld;
                #endif
                #ifdef USE_INSTANCING
                    fixtureWorld = instanceMatrix * fixtureWorld;
                #endif
                vFixtureWorldPosition = (modelMatrix * fixtureWorld).xyz;
            `)
            shader.fragmentShader = declarations + shader.fragmentShader.replace('#include <lights_fragment_begin>', containmentLightingChunk())
        }
        material.customProgramCacheKey = () => key + ':fixture-containment-v4'
        material.needsUpdate = true
    }
    sync(root: Object3D, camera: Camera) {
        const lights: Object3D[] = []
        root.traverseVisible(object => {
            if ((object.type === 'PointLight' || object.type === 'SpotLight' || object.type === 'RectAreaLight') && object.layers.test(camera.layers)) lights.push(object)
        })
        // Exact WebGLLights ordering: shadows, then projection maps, stable traversal.
        lights.sort((a, b) => Number(b.castShadow) * 2 - Number(a.castShadow) * 2
            + Number('map' in b && !!b.map) - Number('map' in a && !!a.map))
        const counts = { Point: 0, Spot: 0, Area: 0 }
        for (const light of lights) {
            const kind = light.type === 'PointLight' ? 'Point' : light.type === 'SpotLight' ? 'Spot' : 'Area'
            const index = counts[kind]++
            if (kind === 'Area') {
                const tint = light.userData.previewDaylight && light.userData.bounce
                const slot = this.uniforms.windowBounce.value[index] ??= new Vector4()
                if (tint) slot.set(tint.r, tint.g, tint.b, light.userData.decay ?? .16)
                else slot.set(0,0,0,0)
                for (const axis of ['X', 'Y', 'Z'] as const) {
                    const gradient = tint && light.userData.gradient?.[axis.toLowerCase()]
                    const entry = this.uniforms[`windowGradient${axis}`].value[index] ??= new Vector4()
                    if (gradient) entry.set(gradient.r, gradient.g, gradient.b, 0)
                    else entry.setScalar(0)
                }
                const visibility = this.uniforms.windowVisibility.value[index] ??= new Vector4()
                if (tint && light.userData.visibility) visibility.copy(light.userData.visibility)
                else visibility.setScalar(1)
            }
            let owner: Object3D | null = light
            while (owner && !owner.userData.fixtureContainment) owner = owner.parent
            const domain: LightContainment = owner?.userData.fixtureContainment ?? UNCONTAINED
            // Domains use floor coordinates. The owning group remains unrotated;
            // its parent floor supplies stacked/exploded Y translation.
            let floor: Object3D | null = owner
            while (floor && floor.userData.fixtureFloorElevation === undefined) floor = floor.parent
            const floorY: number = floor?.userData.fixtureFloorElevation ?? 0
            const values = [domain.bounds, [domain.heights[0] + floorY, domain.heights[1] + floorY, 0, 0], [...domain.plane, 0]]
            for (const [i, suffix] of ['Bounds', 'Heights', 'Planes'].entries()) {
                const array = this.uniforms[`fixture${kind}${suffix}` as keyof typeof this.uniforms].value as Vector4[]
                if (!array[index]) array[index] = new Vector4()
                array[index].fromArray(values[i])
            }
        }
    }
}
