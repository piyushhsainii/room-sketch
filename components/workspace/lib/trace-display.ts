import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = /* glsl */`
    varying vec2 uvScreen;
    void main() {
        uvScreen = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`

const fragmentShader = /* glsl */`
    varying vec2 uvScreen;
    uniform sampler2D sampleMap, historyMap, currentDepth, previousDepth;
    uniform mat4 clipToWorld, previousViewProjection;
    uniform vec2 texel;
    uniform float historyWeight, radius;

    float traceLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    void main() {
        vec3 center = texture2D(sampleMap, uvScreen).rgb;
        float low1 = 1e10;
        float low2 = 1e10;
        float low3 = 1e10;
        float low4 = 1e10;
        float low5 = 1e10;
        // A neighborhood median gives isolated HDR fireflies limited influence.
        for (int y = -1; y <= 1; ++y) {
            for (int x = -1; x <= 1; ++x) {
                float v = traceLuma(texture2D(sampleMap, uvScreen + vec2(float(x), float(y)) * texel).rgb);
                float swapValue = max(low1, v); low1 = min(low1, v); v = swapValue;
                swapValue = max(low2, v); low2 = min(low2, v); v = swapValue;
                swapValue = max(low3, v); low3 = min(low3, v); v = swapValue;
                swapValue = max(low4, v); low4 = min(low4, v); v = swapValue;
                low5 = min(low5, v);
            }
        }

        float ceiling = low5 * 3.0 + 0.08;
        center *= min(1.0, ceiling / max(0.0001, traceLuma(center)));
        float centerDepth = texture2D(currentDepth, uvScreen).r;
        vec3 total = vec3(0.0);
        vec3 localMin = center;
        vec3 localMax = center;
        float totalWeight = 0.0;
        for (int y = -2; y <= 2; ++y) {
            for (int x = -2; x <= 2; ++x) {
                vec2 stepSize = vec2(float(x), float(y));
                vec2 coord = uvScreen + stepSize * texel * radius;
                vec3 c = texture2D(sampleMap, coord).rgb;
                c *= min(1.0, ceiling / max(0.0001, traceLuma(c)));
                float d = abs(texture2D(currentDepth, coord).r - centerDepth);
                float l = abs(log2(traceLuma(c) + 0.035) - log2(low5 + 0.035));
                float weight = exp(-0.25 * dot(stepSize, stepSize) - 1.0 * l - 7000.0 * d);
                total += c * weight;
                totalWeight += weight;
                if (d < 0.00015) {
                    localMin = min(localMin, c);
                    localMax = max(localMax, c);
                }
            }
        }
        vec3 result = total / max(0.0001, totalWeight);

        if (historyWeight > 0.0 && centerDepth < 0.999999) {
            vec4 world = clipToWorld * vec4(uvScreen * 2.0 - 1.0, centerDepth * 2.0 - 1.0, 1.0);
            vec4 previousClip = previousViewProjection * (world / world.w);
            if (previousClip.w > 0.0) {
                vec3 previousNdc = previousClip.xyz / previousClip.w;
                vec2 previousUv = previousNdc.xy * 0.5 + 0.5;
                if (all(greaterThan(previousUv, vec2(0.0))) && all(lessThan(previousUv, vec2(1.0)))) {
                    float expectedDepth = previousNdc.z * 0.5 + 0.5;
                    float savedDepth = texture2D(previousDepth, previousUv).r;
                    if (savedDepth < 0.999999 && abs(savedDepth - expectedDepth) < 0.00012) {
                        vec3 history = texture2D(historyMap, previousUv).rgb;
                        result = mix(result, clamp(history, localMin, localMax), historyWeight);
                    }
                }
            }
        }
        gl_FragColor = vec4(result, 1.0);
    }
`

export function createTraceDisplay(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    function buffer() {
        return {
            color: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
            depth: new THREE.WebGLRenderTarget(1, 1, {
                depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
            }),
        }
    }
    let previous = buffer()
    let next = buffer()
    let hasHistory = false
    const depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
    const previousViewProjection = new THREE.Matrix4()
    const clipToWorld = new THREE.Matrix4()
    const material = new THREE.ShaderMaterial({
        vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
        uniforms: {
            sampleMap: { value: null }, historyMap: { value: null },
            currentDepth: { value: null }, previousDepth: { value: null },
            clipToWorld: { value: clipToWorld }, previousViewProjection: { value: previousViewProjection },
            texel: { value: new THREE.Vector2() }, historyWeight: { value: 0 }, radius: { value: 1 },
        },
    })
    const presentMaterial = new THREE.ShaderMaterial({
        vertexShader, depthTest: false, depthWrite: false,
        uniforms: { tracedColor: { value: null } },
        fragmentShader: /* glsl */`
            varying vec2 uvScreen;
            uniform sampler2D tracedColor;
            void main() {
                gl_FragColor = texture2D(tracedColor, uvScreen);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    })
    const quad = new FullScreenQuad(material)

    return {
        resize(width: number, height: number) {
            for (const frame of [previous, next]) {
                frame.color.setSize(width, height)
                frame.depth.setSize(width, height)
            }
            hasHistory = false
        },
        present(camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, sampleCount: number, moving: boolean) {
            const originalMaterial = scene.overrideMaterial
            scene.overrideMaterial = depthMaterial
            renderer.setRenderTarget(next.depth)
            try {
                renderer.render(scene, camera)
            } finally {
                scene.overrideMaterial = originalMaterial
                renderer.setRenderTarget(null)
            }

            clipToWorld.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
            const uniforms = material.uniforms
            uniforms.sampleMap.value = target.texture
            uniforms.historyMap.value = previous.color.texture
            uniforms.currentDepth.value = next.depth.depthTexture
            uniforms.previousDepth.value = previous.depth.depthTexture
            uniforms.texel.value.set(1 / target.width, 1 / target.height)
            uniforms.radius.value = moving ? 1 : 1.5
            uniforms.historyWeight.value = hasHistory ? moving ? 0.65 : sampleCount < 8 ? 0.35 : 0 : 0
            quad.material = material
            renderer.setRenderTarget(next.color)
            try {
                quad.render(renderer)
            } finally {
                renderer.setRenderTarget(null)
            }

            presentMaterial.uniforms.tracedColor.value = next.color.texture
            quad.material = presentMaterial
            quad.render(renderer)
            previousViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
            const completed = next
            next = previous
            previous = completed
            hasHistory = true
        },
        dispose() {
            quad.dispose()
            material.dispose()
            depthMaterial.dispose()
            presentMaterial.dispose()
            for (const frame of [previous, next]) {
                frame.depth.dispose()
                frame.color.dispose()
            }
        },
    }
}
