import { LightPowerControls } from './LightPowerControls'
import { MirrorLighting } from './MirrorLighting'
import { DaylightEnvironment, WindowDaylight, WindowDistance } from './DaylightEnvironment'
import { fitSunShadow } from './lib/daylight'
import { SmoothOrbitZoom, cancelSmoothOrbitZoom } from './SmoothOrbitZoom'
import {WeatherEffects} from './WeatherEffects'
import {sceneWeather,sceneSunlightColor,weatherAppearance} from './lib/scene-weather'
import {SceneBatch,useScenePreparing} from './ScenePreparation'
import { stairCutoutFootprint } from './lib/stairs-constants'
import { forwardRef, memo, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef } from "react"
import { OrbitControls, Sky } from "@react-three/drei"
import { DEFAULT_SCENE_CONFIG, DEFAULT_FP, FloorPlanState } from "./lib/constants"
import { WalkModeControls, type WalkPose } from "./WalkModeControls"
import type { ReactNode, RefObject } from "react"
import type { SceneConfig } from "./lib/scene-config"
import { applyLens, applyPose, normalizeLens, type CameraLens } from "./lib/camera-lens"
import type { PresentationOptions } from './lib/presentation-export'
import { CameraView } from "./lib/camera"
import { useThree } from "@react-three/fiber"
import { computeTopDownView, getFloorContentBounds } from "@/lib/helpers"
import * as THREE from "three"
import { sunIntensity, sunPosition, sunVectorFromAngles } from "./lib/sunPosition"
import type { SceneQuality } from './hooks/useSceneQuality'
import type { RoofConfig } from './lib/floor-data'
import type { InspectionMode } from './mesh/inspection-wall'
import { BuildingRoof } from './mesh/building-shell'
import { FloorMat } from './objects/floormat'
import type { FloorMaterial } from './lib/constants'
import type { previewOutdoorAnchor } from './lib/outdoor-anchors'
import { Floor } from "./lib/floor-data"
import { FloorGeometry } from "./FloorGeometry"
import { revisionMarkers } from "./lib/revision-highlights"
import type { RevisionEntityChange } from "@/lib/workspace/revision-types"
import { DesignedWindowFrames } from './objects/window-variant3d'
import { InteractiveScene, INTERACTION_GUIDE_LAYER } from "./InteractiveScene"
import { getPreviewFloors } from "./lib/floor-view"
import { getStairConnections, withStairOpenings } from "./lib/stair-connections"
import { StairsMesh } from "./mesh/stairsMesh"

import { FurnitureQuality } from './lib/furniture-quality'
import { SceneTextures } from "./texture/scene-textures"
import { resolveRealLightIds } from './lib/render-light-budget'
import { SceneShadowCache } from './SceneShadowCache'
import { SceneLightsEnabled, SceneRenderOptimizations } from './lib/render-policy'
import { CheapPreviewGlass } from './PreviewGlassMaterial'
import { buildRoofFaces } from './lib/roof-geometry'
import { fitPreviewCamera, overviewDirection } from './lib/preview-framing'

// Neutral clay-gray backdrop instead of stark white — keeps the model from
// dissolving into an infinite white void and matches the app's canvas color
// elsewhere. Stage platform is a slightly lighter tone so it still reads as
// a distinct surface against this background.
const SCENE_BG = '#E5E5E5'
const STAGE_COLOR = '#EEEEEC'
const FOG_COLOR = '#E2E2E0'

export type Scene3DHandle = {
    drawCreatorFrame: (shot: THREE.PerspectiveCamera, output: HTMLCanvasElement) => boolean
    restorePreview: () => void
    pathTracingSource: () => { world: THREE.Scene; model: THREE.Group | null; stage: THREE.Mesh | null; camera: THREE.PerspectiveCamera };
    flyTo: (view: CameraView) => void
    frameInspection: (preset: 'preset-top' | 'preset-iso') => void
    getCurrentView: () => Pick<CameraView, 'position' | 'target' | 'lens'> | null
    setLens: (lens: CameraLens) => void
    exportPresentation: (options: PresentationOptions) => Promise<Blob>
    captureSnapshot: (view?: CameraView) => Promise<Blob | null>
    reviewAssets: () => { pending: number; fallbacks: { asset: string; kind: string }[] }
    renderReview: (view: CameraView) => string | null
}

type Scene3DProps = {
    renderView?: (camera: THREE.Camera) => void
    exportRootRef: any
    floors: Floor[]
    activeFloorId: string
    activeFp: FloorPlanState
    viewMode: 'single' | 'stacked' | 'stacked-full'
    showUnderlay: boolean
    sceneConfig?: SceneConfig
    showTextures?: boolean
    showLightControls?: boolean
    walkMode?: boolean
    walkPoseRef?: RefObject<WalkPose | null>
    onExitWalk?: () => void
    interactiveMode?: boolean
    allowFurnitureBatches?: boolean
    selectedId?: string | null
    onSelect?: (id: string | null) => void
    objectPanel?: ReactNode
    panelPortal?: RefObject<HTMLDivElement | null>
    onChangeObject?: (update: (current: FloorPlanState) => FloorPlanState) => void
    onChangeFloor?: (floorId: string, update: (current: FloorPlanState) => FloorPlanState) => void
    overlappingIds?: Set<string>
    reviewMarks?: { color: string; positions: Float32Array }[]
    revisionHighlights?: RevisionEntityChange[]
    cutoutDrawInProgress: boolean
    inspection?: InspectionMode
    xrayOpacity?: number
    inspectionFloors?: ReadonlySet<string>
    floorSpacing?: number
    roof?: RoofConfig
    designed?: boolean
    quality?: SceneQuality
    outdoorGuide?: ReturnType<typeof previewOutdoorAnchor>
    onInteriorOrbit?: () => void
    preserveCamera?: boolean
    onCameraInteraction?: () => void
}

const Scene3D = forwardRef<Scene3DHandle, Scene3DProps>(function Scene3D(
    {
        exportRootRef,
        floors,
        activeFloorId,
        viewMode,
        showUnderlay,
        sceneConfig,
        showTextures = true,
        showLightControls = false,
        walkMode = false,
        walkPoseRef,
        onExitWalk,
        interactiveMode = false,
        allowFurnitureBatches = true,
        selectedId,
        onSelect,
        objectPanel,
        panelPortal,
        onChangeObject,
        onChangeFloor,
        overlappingIds,
        reviewMarks, revisionHighlights,
        activeFp: liveFp,
        cutoutDrawInProgress, inspection = 'solid', xrayOpacity = 0.3, inspectionFloors, floorSpacing = 0, roof,
        designed = false, quality = 'balanced', onInteriorOrbit, outdoorGuide,
        preserveCamera = false, onCameraInteraction, renderView
    },
    ref
) {
    const cfg = sceneConfig ?? DEFAULT_SCENE_CONFIG
    const optimize = useContext(SceneRenderOptimizations)
    const controlsRef = useRef<any>(null)
    const sunTarget=useMemo(()=>new THREE.Object3D(),[])
    const stageRef = useRef<THREE.Mesh>(null)
    const geometryRef = useRef<THREE.Group>(null)
    const activeFloorRef = useRef<THREE.Group>(null)
    const hasFramed = useRef(false)
    const editing = interactiveMode && !walkMode && !!onSelect
    const displayMode = walkMode ? 'solid' : inspection
    // Subscribe only to scene inputs: frameloop/progress changes must not rebuild the building.
    const gl=useThree(state=>state.gl)
    const scene=useThree(state=>state.scene)
    const camera=useThree(state=>state.camera)
    const size=useThree(state=>state.size)
    const invalidate=useThree(state=>state.invalidate)
    const isPreparing=useScenePreparing()
    const shadowTransforming = useRef(false)
    const onTransformActivity = useCallback((active: boolean) => { shadowTransforming.current = active; invalidate() }, [invalidate])

    const activeFloor = floors.find(f => f.id === activeFloorId)
    const activeFp: FloorPlanState = liveFp ?? activeFloor?.state ?? DEFAULT_FP
    const activeElevation = activeFloor?.elevation ?? 0
    const floorsToRender = useMemo(() => {
        if (walkMode) return floors.filter(floor => floor.visible || floor.id === activeFloorId)
        if (inspectionFloors && displayMode !== 'solid') return floors.filter(floor => inspectionFloors.has(floor.id))
        return getPreviewFloors(floors, activeFloor, viewMode)
    }, [floors, activeFloor, activeFloorId, viewMode, walkMode, inspectionFloors, displayMode])
    const spacing = displayMode === 'solid' ? 0 : floorSpacing
    const floorY = (floor: Floor) => floor.elevation - activeElevation + (floor.order - (activeFloor?.order ?? 0)) * spacing
    const roofFloors = useMemo(() => floors.map(floor => floor.id === activeFloorId ? { ...floor, state: activeFp } : floor), [floors, activeFloorId, activeFp])
    const stairConnections = useMemo(() => getStairConnections(roofFloors), [roofFloors])
    const stairCeilingCutouts = useMemo(() => {
        const cutouts = new Map<string, ReturnType<typeof stairCutoutFootprint>[]>()
        for (const { source, stair } of stairConnections) {
            if (stair.autoCutout === false || stair.openingMode === 'none') continue
            const existing = cutouts.get(source.id) ?? []
            existing.push(stairCutoutFootprint(stair))
            cutouts.set(source.id, existing)
        }
        return cutouts
    }, [stairConnections])
    const previewStates = useMemo(() => new Map(floorsToRender.map(floor => {
        const state = withStairOpenings(floor.id === activeFloorId ? activeFp : floor.state, stairConnections, floor.id)
        const openings = walkMode ? state.openings.map(opening => opening.type === 'door' ? { ...opening, isOpen: true } : opening) : state.openings
        return [floor.id, walkMode ? { ...state, openings } : state] as const
    })), [floorsToRender, activeFloorId, activeFp, stairConnections, walkMode])
    const roofBatches=useMemo(()=>displayMode==='solid'&&roof&&roofFloors.filter(floor=>floorsToRender.some(f=>f.id===floor.id)).map(floor=>
        <SceneBatch key={'roof:'+floor.id}><BuildingRoof roof={roof} floor={floor} floors={roofFloors}
            elevation={floor.elevation-activeElevation+(floor.order-(activeFloor?.order??0))*spacing}/></SceneBatch>),
        [displayMode,roof,roofFloors,floorsToRender,activeElevation,activeFloor?.order,spacing])
    const incomingStairs = stairConnections.filter(connection => displayMode === 'solid' && connection.destination.id === activeFloorId &&
        !floorsToRender.some(floor => floor.id === connection.source.id))

    const visibleBounds = useMemo(() => {
        const extents = new THREE.Box3()
        for (const floor of floorsToRender) {
            const state = floor.id === activeFloorId ? activeFp : floor.state
            const bounds = getFloorContentBounds(state)
            if (!bounds) continue
            const y = floor.elevation - activeElevation + (floor.order - (activeFloor?.order ?? 0)) * spacing
            const height = Math.max(state.roomHeight, ...state.lineSegments.map(wall => wall.height ?? 0), ...state.stairs.map(stair => stair.rise ?? 0))
            extents.expandByPoint(new THREE.Vector3(bounds.minX, y, bounds.minZ))
            extents.expandByPoint(new THREE.Vector3(bounds.maxX, y + height, bounds.maxZ))
        }
        if (roof && displayMode === 'solid') for (const face of buildRoofFaces(roof, roofFloors)) {
            if (!floorsToRender.some(floor => floor.id === face.floorId)) continue
            for (const [x, y, z] of face.points) extents.expandByPoint(new THREE.Vector3(x, y - activeElevation, z))
        }
        return extents
    }, [floorsToRender, activeFloorId, activeFp, activeElevation, activeFloor?.order, spacing, displayMode, roofFloors, roof])
    const perspective = camera as THREE.PerspectiveCamera
    const { fov } = perspective
    const hasViewport = size.width > 0 && size.height > 0
    const hasPreviewContent = !visibleBounds.isEmpty()
    const aspect = hasViewport ? size.width / size.height : 1
    const exporting = useRef(false)
    const revision = useRef(0)
    useEffect(() => {
        revision.current++
        return () => { revision.current++ }
    }, [floors, liveFp, activeFloorId, sceneConfig, roof, displayMode, showTextures, quality, viewMode, inspectionFloors])

    const setLens = useCallback((value: CameraLens) => {
        const lens = normalizeLens(value)
        applyLens(perspective, lens)
        const controls = controlsRef.current
        if (controls) {
            controls.minPolarAngle = lens.level ? Math.PI / 2 : .05
            controls.maxPolarAngle = lens.level ? Math.PI / 2 : Math.PI / 2 - .02
            if (lens.level) {
                // Keep eye position when levelling an overhead or steeply tilted camera.
                const offset = controls.target.clone().sub(perspective.position)
                const distance = Math.max(1, offset.length())
                offset.y = 0
                if (offset.lengthSq() < 1e-8) offset.set(0, 0, -1)
                controls.target.copy(perspective.position).addScaledVector(offset.normalize(), distance)
            }
            controls.update()
        }
        invalidate()
    }, [perspective, invalidate])
    useEffect(() => {
        if (perspective.userData.roomSketchLens) setLens(perspective.userData.roomSketchLens)
    }, [aspect, setLens, perspective, walkMode])
    const overview = useMemo(() => fitPreviewCamera(visibleBounds, overviewDirection, fov, aspect), [visibleBounds, fov, aspect])
    const maxOrbitDistance = Math.max(100, overview.distance * 1.8, overview.span * 2)

    useEffect(() => {
        const far = Math.max(500, maxOrbitDistance + overview.span)
        if (perspective.far === far) return
        perspective.far = far
        perspective.updateProjectionMatrix()
        invalidate()
    }, [perspective, maxOrbitDistance, overview.span, invalidate])

    useImperativeHandle(ref, () => ({
        restorePreview: () => invalidate(),
        setLens,
        exportPresentation: async options => {
            if (exporting.current) throw new Error('Another export is running.')
            const snapshot = revision.current
            const shot = perspective.clone()
            if (options.view) applyPose(shot, options.view)
            shot.layers.disable(INTERACTION_GUIDE_LAYER)
            exporting.current = true
            try {
                const { exportPresentation } = await import('./lib/presentation-export')
                return await exportPresentation(gl, scene, shot, stageRef.current, options,
                    () => snapshot !== revision.current || isPreparing())
            } finally {
                exporting.current = false
                invalidate()
            }
        },
        drawCreatorFrame: (shot, output) => {
            if (isPreparing() || gl.getContext().isContextLost()) return false
            const context = output.getContext('2d')
            if (!context) return false
            // The independent camera projects at the output aspect. Resampling
            // the full buffer reverses the temporary viewport stretch.
            shot.layers.disable(INTERACTION_GUIDE_LAYER)
            shot.aspect = output.width / output.height
            shot.updateProjectionMatrix()
            if (renderView) renderView(shot)
            else gl.render(scene, shot)
            if (isPreparing() || gl.getContext().isContextLost()) return false
            context.drawImage(gl.domElement, 0, 0, output.width, output.height)
            return true
        },
        pathTracingSource: () => ({ world: scene, model: geometryRef.current, stage: stageRef.current, camera: perspective }),
        flyTo: (view: CameraView) => {
            const apply = () => {
                const controls = controlsRef.current
                if (!controls) {
                    requestAnimationFrame(apply)
                    return
                }
                cancelSmoothOrbitZoom(controls)
                controls.object.position.set(...view.position)
                controls.target.set(...view.target)
                setLens(view.lens ?? {})
            }
            apply()
        },
        frameInspection: preset => {
            const controls = controlsRef.current
            if (!controls) return
            if (visibleBounds.isEmpty()) return
            setLens({})
            const direction = preset === 'preset-top' ? new THREE.Vector3(0, 1, 0.051) : new THREE.Vector3(0.64, 0.7, 1)
            const view = fitPreviewCamera(visibleBounds, direction, 45, aspect)
            cancelSmoothOrbitZoom(controls)
            controls.target.copy(view.target)
            controls.object.position.copy(view.position)
            controls.update()
            invalidate()
        },
        getCurrentView: () => {
            const controls = controlsRef.current
            if (!controls) return null
            return {
                lens: normalizeLens(perspective.userData.roomSketchLens),
                position: controls.object.position.toArray() as [number, number, number],
                target: controls.target.toArray() as [number, number, number],
            }
        },
        reviewAssets: () => {
            let pending = isPreparing()?1:0
            const fallbacks = new Map<string, { asset: string; kind: string }>()
            const report = (value?: { asset: string; kind: string }) => {
                if (!value) return
                if (value.kind === 'loading') pending++
                else if (fallbacks.size < 48) fallbacks.set(JSON.stringify(value), value)
            }
            scene.traverseVisible(object => {
                report(object.userData.reviewAsset)
                if (object instanceof THREE.Mesh) for (const material of Array.isArray(object.material) ? object.material : [object.material]) report(material.userData.reviewAsset)
            })
            return { pending, fallbacks: [...fallbacks.values()] }
        },
        renderReview: view => {
            if (isPreparing() || gl.getContext().isContextLost()) return null
            const shot = perspective.clone()
            applyPose(shot, view)
            shot.layers.disable(INTERACTION_GUIDE_LAYER)
            if (renderView) renderView(shot)
            else gl.render(scene, shot)
            // The draw guard may have queued preparation instead of drawing.
            if (isPreparing() || gl.getContext().isContextLost()) return null
            return gl.domElement.toDataURL('image/jpeg', .82)
        },
        captureSnapshot: async (view?: CameraView): Promise<Blob | null> => {
            if(isPreparing())return null
            const canvasEl = gl.domElement
            const aspect = canvasEl.width / canvasEl.height
            const fovDegrees = 45

            // Use the caller-provided view if given; otherwise keep the existing
            // default (computed top-down framing of the active floor's content).
            const resolvedPosition = view?.position ?? computeTopDownView(activeFp, aspect, fovDegrees).position
            const resolvedTarget = view?.target ?? computeTopDownView(activeFp, aspect, fovDegrees).target

            const snapCamera = camera.clone() as THREE.PerspectiveCamera
            snapCamera.layers.disable(INTERACTION_GUIDE_LAYER)
            applyPose(snapCamera, { position: resolvedPosition, target: resolvedTarget, lens: view?.lens })

            const width = canvasEl.width
            const height = canvasEl.height
            const renderTarget = new THREE.WebGLRenderTarget(width, height, {
                format: THREE.RGBAFormat,
                type: THREE.UnsignedByteType,
            })

            const prevTarget = gl.getRenderTarget()
            const guides = scene.children.filter(object => object.visible && object.userData.workspaceTransformGuide)
            gl.setRenderTarget(renderTarget)
            const pixels = new Uint8Array(width * height * 4)
            try {
                guides.forEach(object => { object.visible = false })
                if (renderView) renderView(snapCamera)
                else gl.render(scene, snapCamera)
                if(isPreparing())return null
                gl.readRenderTargetPixels(renderTarget, 0, 0, width, height, pixels)
            } finally {
                guides.forEach(object => { object.visible = true })
                gl.setRenderTarget(prevTarget)
                renderTarget.dispose()
            }

            const offscreen = document.createElement('canvas')
            offscreen.width = width
            offscreen.height = height
            const ctx = offscreen.getContext('2d')!
            const imageData = ctx.createImageData(width, height)

            const rowBytes = width * 4
            for (let y = 0; y < height; y++) {
                const srcStart = (height - y - 1) * rowBytes
                imageData.data.set(pixels.subarray(srcStart, srcStart + rowBytes), y * rowBytes)
            }
            ctx.putImageData(imageData, 0, 0)

            return new Promise<Blob | null>((resolve) => {
                offscreen.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
            })
        },
    }), [gl, activeFp, camera, perspective, visibleBounds, fov, aspect, invalidate, scene, isPreparing, renderView, setLens])

    useEffect(() => {
        if (walkMode || !hasViewport) return
        const controls = controlsRef.current
        if (!controls) return

        cancelSmoothOrbitZoom(controls)
        const { position: targetPos, target: targetLookAt } = overview
        if (!hasFramed.current) {
            hasFramed.current = true
            controls.object.position.copy(targetPos)
            controls.target.copy(targetLookAt)
            controls.update()
            invalidate()
            return
        }
        if (preserveCamera) return
        const startPos = controls.object.position.clone()
        const startLookAt = controls.target.clone()

        const start = performance.now()
        const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 600
        let raf = 0

        function easeOutCubic(t: number) { return 1 - Math.pow(1 - t, 3) }

        function tick(now: number) {
            const t = Math.min(1, (now - start) / duration)
            const k = easeOutCubic(t)
            controls.object.position.lerpVectors(startPos, targetPos, k)
            controls.target.lerpVectors(startLookAt, targetLookAt, k)
            controls.update()
            invalidate()
            if (t < 1) raf = requestAnimationFrame(tick)
        }

        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeFloorId, viewMode, walkMode, hasViewport, hasPreviewContent])

    // Lighting uniforms must not invalidate every room, slab, model and opening.
    const geometryCfg=useMemo(()=>({...DEFAULT_SCENE_CONFIG,rooms:cfg.rooms,wallRoughness:cfg.wallRoughness,
        wallTextured:cfg.wallTextured,showFurniture:cfg.showFurniture,doorStyle:cfg.doorStyle,
        globalFloorMaterial:cfg.globalFloorMaterial,globalWallMaterial:cfg.globalWallMaterial}),
        [cfg.rooms,cfg.wallRoughness,cfg.wallTextured,cfg.showFurniture,cfg.doorStyle,cfg.globalFloorMaterial,cfg.globalWallMaterial])
    const sunTimeOfDay = cfg.sunTimeOfDay ?? 12
    const sunCompassHeading = cfg.sunCompassHeading ?? 180
    const sunEnabled = cfg.sunToolEnabled ?? false

    const sunAllX = [...activeFp.rooms.flatMap(r => [r.x, r.x + r.width]), ...activeFp.lineNodes.map((n) => n.x)]
    const sunAllZ = [...activeFp.rooms.flatMap(r => [r.z, r.z + r.depth]), ...activeFp.lineNodes.map((n) => n.z)]
    const sunCx = sunAllX.length ? (Math.min(...sunAllX) + Math.max(...sunAllX)) / 2 : 0
    const sunCz = sunAllZ.length ? (Math.min(...sunAllZ) + Math.max(...sunAllZ)) / 2 : 0
    const sunSpan = sunAllX.length ? Math.max(Math.max(...sunAllX) - Math.min(...sunAllX), Math.max(...sunAllZ) - Math.min(...sunAllZ), 5) : 10

    const { azimuth, elevation } = sunPosition(sunTimeOfDay, sunCompassHeading)
    const sunVec = sunEnabled ? sunVectorFromAngles(azimuth, elevation, 1) : { x: 1, y: 1.5, z: 1 }
    const sunColor = sceneSunlightColor(cfg,sunTimeOfDay,sunEnabled)
    const sunIntensityVal = sunEnabled ? sunIntensity(sunTimeOfDay) * 2.2 : 1.5

    const sunAzRad = (azimuth * Math.PI) / 180
    const sunElRad = (elevation * Math.PI) / 180
    const sunDirX = Math.cos(sunElRad) * Math.sin(sunAzRad)
    const sunDirY = Math.sin(sunElRad)
    const sunDirZ = -Math.cos(sunElRad) * Math.cos(sunAzRad)
    const isNight = sunEnabled && (sunTimeOfDay < 6 || sunTimeOfDay > 19.5)
    const weather=sceneWeather(cfg.weather)
    const atmosphere=weatherAppearance(weather,isNight)

    const lowestGroupY = floorsToRender.length > 0
        ? Math.min(...floorsToRender.map(floorY), ...incomingStairs.map(connection => connection.source.elevation - activeElevation))
        : 0
    const groundPlaneY = lowestGroupY - 0.02

    // Stage platform sizing — reuses the same content-bounds calc already
    // driving the shadow camera (sunCx/sunCz/sunSpan) so the platform always
    // comfortably contains whatever's on the active floor(s), with margin so
    // the building doesn't look like it's balanced right at the edge.
    const bounds = designed ? getFloorContentBounds(activeFp) : null
    const stageRadius = Math.max(sunSpan * 0.85, bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.86 : 0, 6)

    const realLightIds = useMemo(() => optimize ? resolveRealLightIds(floorsToRender.map(f => f.id === activeFloorId ? { ...f, state: activeFp } : f), activeFloorId, quality,
        // Keep coverage across floors while limiting overlapping light work in Balanced overviews.
        quality === 'balanced' && viewMode === 'stacked-full' && floorsToRender.length > 1 && !walkMode ? 8 : undefined) : undefined,
        [floorsToRender, activeFloorId, activeFp, quality, optimize, viewMode, walkMode])
    // Fixture point shadows require six building renders per light. Daylight owns
    // the single real-time shadow map; fixture geometry/emission stays intact.
    const shadowEligibleIds = useMemo(() => new Set<string>(), [])
    const shadowRevision = useMemo(() => ({ previewStates, geometryCfg, roof, quality, spacing, displayMode, showTextures, realLightIds }),
        [previewStates, geometryCfg, roof, quality, spacing, displayMode, showTextures, realLightIds])
    // The scene allocator already reserves cove illumination; a second budget
    // can otherwise discard the very strips it selected.
    const stripRealLightIds = realLightIds
    const shadowMapSize = quality === 'high' ? 2048 : 1024
    const sun = fitSunShadow(visibleBounds, sunVec, shadowMapSize)
    useEffect(() => {
        invalidate()
    }, [viewMode, floors, showUnderlay, activeFloorId, displayMode, xrayOpacity, floorSpacing, inspectionFloors, showTextures, activeFp, cfg, quality, selectedId, outdoorGuide, reviewMarks, revisionHighlights, roof, invalidate])
    return (
        <SceneLightsEnabled.Provider value={cfg.lightsEnabled !== false}>
        <CheapPreviewGlass.Provider value={optimize}>
        <FurnitureQuality.Provider value={quality}>
        <SceneTextures.Provider value={showTextures}>
        <MirrorLighting quality={quality} revision={shadowRevision} lighting={cfg} transforming={shadowTransforming}>
            {optimize && <SceneShadowCache revision={shadowRevision} lightingRevision={cfg} transforming={shadowTransforming} />}
            <color attach="background" args={[weather==='fair'?SCENE_BG:atmosphere.sky]} />

            {/* Visible staging platform — a circular disc the model sits on,
                sized to the active floor(s)' content bounds with margin.
                receiveShadow picks up the directional light's cast shadow
                (already enabled below), giving the grounded, staged look
                instead of the model floating in an infinite void. */}
            <mesh
                ref={stageRef}
                // Let the room depth reject hidden platform fragments before shading.
                renderOrder={100}
                position={[sunCx, groundPlaneY, sunCz]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
            >
                <circleGeometry args={[stageRadius, 64]} />
                {designed && cfg.groundMaterial
                    ? <FloorMat mat={cfg.groundMaterial as FloorMaterial} width={stageRadius * 2} depth={stageRadius * 2} />
                    : <meshStandardMaterial color={STAGE_COLOR} roughness={0.95} />}
            </mesh>

            {(cfg.fogEnabled||weather!=='fair') && <fog attach="fog" args={[weather==='fair'?FOG_COLOR:atmosphere.sky, overview.fogNear*(1-atmosphere.fog), overview.fogFar*(1-atmosphere.fog*.7)]} />}
            <WeatherEffects weather={weather} quality={quality}
                radius={visibleBounds.isEmpty()?8:Math.max(stageRadius,Math.hypot(visibleBounds.max.x-visibleBounds.min.x,visibleBounds.max.z-visibleBounds.min.z)/2+2)}
                height={Math.max(12,sunSpan*.5)}
                width={visibleBounds.isEmpty()?6:visibleBounds.max.x-visibleBounds.min.x} depth={visibleBounds.isEmpty()?6:visibleBounds.max.z-visibleBounds.min.z}
                position={visibleBounds.isEmpty()?[0,groundPlaneY,0]:[(visibleBounds.min.x+visibleBounds.max.x)/2,groundPlaneY,(visibleBounds.min.z+visibleBounds.max.z)/2]}/>

            <DaylightEnvironment quality={quality} weather={weather} night={isNight}
                golden={sunEnabled && elevation < 25} />
            {quality === 'high' && displayMode === 'solid' && activeFp.openings.some(op => op.type === 'window') &&
                <WindowDistance fp={activeFp} x={sunCx} z={sunCz} radius={stageRadius} night={isNight} weather={weather} />}
            <WindowDaylight fp={activeFp} finishes={cfg.rooms} quality={quality} enabled={displayMode === 'solid' && previewStates.has(activeFloorId)}
                globalFloorMaterial={cfg.globalFloorMaterial} globalWallMaterial={cfg.globalWallMaterial}
                direction={sun.direction} sunColor={sunColor} weather={weather} night={isNight} />
            <hemisphereLight color="#EDF4FA" groundColor="#A58C71" intensity={Math.min(cfg.ambientIntensity, isNight ? .18 : .45)} />

            <primitive object={sunTarget} position={sun.center}/>
            <directionalLight
                key={shadowMapSize}
                onUpdate={light => light.shadow.camera.updateProjectionMatrix()}
                target={sunTarget}
                color={sunColor}
                intensity={sunIntensityVal*atmosphere.sun}
                position={sun.position}
                castShadow={quality !== 'performance'}
                shadow-mapSize={[shadowMapSize, shadowMapSize]}
                shadow-camera-left={-sun.extent}
                shadow-camera-right={sun.extent}
                shadow-camera-top={sun.extent}
                shadow-camera-bottom={-sun.extent}
                shadow-camera-near={0.1}
                shadow-camera-far={sun.far}
                shadow-bias={sun.bias}
                shadow-normalBias={sun.normalBias}
                shadow-radius={weather === 'fair' ? (quality==='high' ? sun.radius : 1.65) : 3}
            />
                <group userData={{presentationSky:true}} visible={sunEnabled&&weather==='fair'}><Sky
                    distance={450000}
                    sunPosition={[sunDirX, Math.max(sunDirY, -0.05), sunDirZ]}
                    turbidity={8}
                    rayleigh={sunDirY > 0.15 ? 2 : 4}
                    mieCoefficient={0.005}
                    mieDirectionalG={0.8}
                /></group>

            <directionalLight position={[-5, 8, -5]} intensity={sunEnabled ? 0.15 : 0.32} color="#C8D4E8" />

                <hemisphereLight
                    color="#3A4A6B"
                    groundColor="#1A1510"
                    intensity={isNight ? 0.6 : 0}
                />

            {/* Directional shadows and inexpensive furniture contacts ground the scene. */}
            <DesignedWindowFrames.Provider value={designed}>
            <group ref={group => { geometryRef.current = group; if (exportRootRef) exportRootRef.current = group }}>
            {roofBatches}
                {floorsToRender.map(floor => (
                    <group key={floor.id} ref={floor.id === activeFloorId ? activeFloorRef : undefined} position={[0, floorY(floor), 0]} userData={{ fixtureFloorElevation: floorY(floor), workspaceFloorId: floor.id }}>
                        <FloorGeometry
                            fp={previewStates.get(floor.id)!}
                            stairCeilingCutouts={stairCeilingCutouts.get(floor.id)}
                            cfg={geometryCfg}
                            batchFurniture={allowFurnitureBatches && optimize && !editing}
                            furnitureContactShadows={quality !== 'performance'}
                            inspection={displayMode}
                            xrayOpacity={xrayOpacity}
                            selectedId={floor.id === activeFloorId ? selectedId : undefined}
                            outdoorGuide={floor.id === activeFloorId ? outdoorGuide : undefined}
                            opacity={1}
                            overlappingIds={overlappingIds}
                            shadowEligibleIds={shadowEligibleIds}
                            realLightIds={realLightIds}
                            stripRealLightIds={stripRealLightIds}
                            cutoutDrawInProgress={floor.id === activeFloorId ? cutoutDrawInProgress : false}
                        />
                    </group>
                ))}
                {cfg.showFurniture !== false && incomingStairs.map(({ source, destination, stair }) => (
                    <group key={'incoming:' + source.id + ':' + stair.id} position={[0, source.elevation - activeElevation, 0]}>
                        <StairsMesh s={{ ...stair, rise: destination.elevation - source.elevation }} roomHeight={source.state.roomHeight} />
                    </group>
                ))}
            </group>
            </DesignedWindowFrames.Provider>
            {!walkMode && reviewMarks && floorsToRender.some(f => f.id === activeFloorId) &&
                <group userData={{ workspaceTransformGuide: true }}>
                    {reviewMarks.map(mark => <lineSegments key={mark.color} renderOrder={101} raycast={() => {}} frustumCulled={false}>
                        <bufferGeometry>
                            <bufferAttribute attach="attributes-position" args={[mark.positions, 3]} />
                        </bufferGeometry>
                        <lineBasicMaterial color={mark.color} transparent depthTest={false} depthWrite={false} toneMapped={false} />
                    </lineSegments>)}
                </group>}
            {!walkMode && revisionHighlights?.length ? floorsToRender.flatMap(floor =>
                revisionMarkers(previewStates.get(floor.id)!, floor.id, revisionHighlights).map(marker =>
                    <mesh key={floor.id + marker.id} position={[marker.x, floorY(floor) + 0.035, marker.z]}
                        rotation={[-Math.PI / 2, 0, 0]} renderOrder={100}>
                        <ringGeometry args={[marker.radius * 0.86, marker.radius, 36]} />
                        <meshBasicMaterial color="#2563eb" depthTest={false} depthWrite={false} />
                    </mesh>
                )) : null}
            {showLightControls && floorsToRender.map(floor => {
                const onChange = onChangeFloor ? (update: (current: FloorPlanState) => FloorPlanState) => onChangeFloor(floor.id, update)
                    : floor.id === activeFloorId ? onChangeObject : undefined
                return onChange && <group key={'light-controls:' + floor.id} position={[0, floorY(floor), 0]}>
                    <LightPowerControls fp={floor.id === activeFloorId ? activeFp : floor.state} onChange={onChange} />
                </group>
            })}
            {editing && onSelect && (
                <InteractiveScene key={activeFloorId} geometry={geometryRef} activeFloor={activeFloorRef}
                    fp={activeFp} selectedId={selectedId} panel={objectPanel} panelPortal={panelPortal}
                    onSelect={onSelect} onChange={onChangeObject} onTransformActivity={onTransformActivity} />
            )}
            {walkMode ? (
                <WalkModeControls key={activeFloorId} fp={activeFp} surfacesKey={floorsToRender} pose={walkPoseRef} onExit={onExitWalk} />
            ) : (
                <>
                <OrbitControls
                    onStart={onCameraInteraction}
                    ref={controlsRef}
                    makeDefault
                    onEnd={() => {
                        const control = controlsRef.current
                        if (displayMode !== 'solid' || !control || control.getPolarAngle() < 0.9) return
                        const { x, z } = control.target
                        if (activeFp.rooms.some(room => room.wallType !== 'open' && x > room.x && x < room.x + room.width && z > room.z && z < room.z + room.depth))
                            onInteriorOrbit?.()
                    }}
                    enableDamping
                    dampingFactor={0.05}
                    minPolarAngle={0.05}
                    maxPolarAngle={Math.PI / 2 - 0.02}
                    minDistance={1}
                    maxDistance={maxOrbitDistance}
                    screenSpacePanning={false}
                />
                <SmoothOrbitZoom />
                </>
            )}
        </MirrorLighting>
        </SceneTextures.Provider>
        </FurnitureQuality.Provider>
        </CheapPreviewGlass.Provider>
        </SceneLightsEnabled.Provider>
    )
})

export default memo(Scene3D)
