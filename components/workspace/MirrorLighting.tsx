'use client'

import { useLayoutEffect, useMemo, type ReactNode, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CircleGeometry, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, type Scene, type Camera } from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { useVisualSettings } from './hooks/useVisualSettings'
import type { SceneQuality } from './hooks/useSceneQuality'
import { MirrorFaces, mirrorSelector } from './lib/mirror-faces'
import { useSceneAssetProgress } from './lib/scene-asset-progress'
import { EnhancedGlass } from './PreviewGlassMaterial'

/** A single shared reflector bounds both render count and GPU memory across
 * all floors. It sits outside the exported model and never replaces its PBR. */
function reflectionPass(scene: Scene, edge: number, adaptive: boolean, invalidate: () => void) {
    const rectangle = new PlaneGeometry(1, 1), disc = new CircleGeometry(.5, 24)
    const mirror = new Reflector(rectangle, {
        color: 0xf6f8fa, textureWidth: edge, textureHeight: edge, multisample: 0,
    })
    // Apply a neutral reflectance in linear space before preview tone mapping.
    if (mirror.material instanceof ShaderMaterial) {
        mirror.material.fragmentShader = mirror.material.fragmentShader.replace(
            'blendOverlay( base.rgb, color )',
            'base.rgb * color * 0.92',
        )
    }
    mirror.visible = mirror.matrixAutoUpdate = false
    mirror.raycast = () => {}
    mirror.userData.workspaceIgnorePicking = true
    mirror.userData.previewMirror = true
    const capture = mirror.onBeforeRender
    const eye = new Matrix4(), projection = new Matrix4(), plane = new Matrix4()
    let dirty = true, lastMove = -Infinity, dragging = false, still = false
    let timer: ReturnType<typeof setTimeout> | undefined
    mirror.onBeforeRender = (gl, world, camera, geometry, material, group) => {
        const target = gl.getRenderTarget()
        if (world.overrideMaterial || (target && target.texture.name !== 'RoomSketch.Beauty')) return
        const moved = !eye.equals(camera.matrixWorld) || !projection.equals(camera.projectionMatrix)
        const now = performance.now()
        if (!still && adaptive && (moved || dragging)) {
            lastMove = now
            clearTimeout(timer)
            timer = setTimeout(invalidate, 240)
        }
        const size = !still && now - lastMove < 200 ? edge / 2 : edge
        const texture = mirror.getRenderTarget()
        if (!dirty && !dragging && !moved && plane.equals(mirror.matrixWorld) && size === texture.width) return
        texture.setSize(size, size)
        eye.copy(camera.matrixWorld)
        projection.copy(camera.projectionMatrix)
        plane.copy(mirror.matrixWorld)
        mirror.camera.layers.mask = camera.layers.mask
        capture.call(mirror, gl, world, camera, geometry, material, group)
        dirty = dragging
    }
    scene.add(mirror)
    return {
        markDirty() { dirty = true },
        update(face: Mesh | undefined, matrix: Matrix4, transforming: boolean, capturing: boolean) {
            still = capturing
            dragging = transforming
            if (!face) { mirror.visible = false; return }
            const shape = face.geometry.boundingBox!
            const round = shape.max.y - shape.min.y < shape.max.z - shape.min.z
            // Mounted mirrors already have a centered unit outline. Borrow
            // that cached geometry so the reflection follows the curved rim.
            mirror.geometry = face.userData.archedMirror ? face.geometry : round ? disc : rectangle
            mirror.visible = true
            mirror.matrix.copy(matrix)
            mirror.matrixWorldNeedsUpdate = true
        },
        dispose() {
            clearTimeout(timer)
            scene.remove(mirror)
            mirror.dispose()
            rectangle.dispose()
            disc.dispose()
        },
    }
}

type Props = {
    quality: SceneQuality
    revision: unknown
    lighting: unknown
    transforming: RefObject<boolean>
    children: ReactNode
}

const selectors = new WeakMap<Scene, (camera: Camera, capturing: boolean) => void>()
export function selectViewMirror(scene: Scene, camera: Camera) {
    selectors.get(scene)?.(camera, true)
}

export function MirrorLighting({ quality, revision, lighting, transforming, children }: Props) {
    const [settings] = useVisualSettings()
    const { loaded } = useSceneAssetProgress()
    const scene = useThree(state => state.scene)
    const invalidate = useThree(state => state.invalidate)
    const supported = useThree(state => state.gl.extensions.has('EXT_color_buffer_float'))
    const enabled = supported && settings.mirrors && quality !== 'performance'
    const faces = useMemo(() => new Set<Mesh>(), [])
    const runtime = useMemo(() => ({
        select: mirrorSelector(), matrix: new Matrix4(), pass: undefined as ReturnType<typeof reflectionPass> | undefined,
    }), [])
    useLayoutEffect(() => () => {
        runtime.pass?.dispose()
        runtime.pass = undefined
    }, [runtime, scene, enabled, quality, settings.adaptive])
    useLayoutEffect(() => {
        runtime.pass?.markDirty()
        invalidate()
    }, [runtime, revision, lighting, loaded, settings, invalidate])
    function select(camera: Camera, capturing = false) {
        if (!enabled) return
        const face = faces.size && 'isPerspectiveCamera' in camera
            ? runtime.select(faces, camera, runtime.matrix) : undefined
        if (face) runtime.pass ??= reflectionPass(scene, quality === 'high' ? 1024 : 512, settings.adaptive, invalidate)
        runtime.pass?.update(face, runtime.matrix, transforming.current, capturing)
    }
    useLayoutEffect(() => {
        selectors.set(scene, select)
        return () => { selectors.delete(scene) }
    })
    useFrame(({camera}) => select(camera))
    return <EnhancedGlass.Provider value={settings.glass && quality === 'high'}>
        <MirrorFaces.Provider value={enabled ? faces : null}>{children}</MirrorFaces.Provider>
    </EnhancedGlass.Provider>
}
