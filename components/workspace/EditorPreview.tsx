"use client";

import { WebGPUReviewPanel } from './WebGPUReviewPanel';

import { AnimatePresence } from 'motion/react'
import dynamic from 'next/dynamic'
import { ACESFilmicToneMapping, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { Html } from '@react-three/drei';
import { Lightbulb, LightbulbOff, MapPin } from 'lucide-react';

import { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type Ref } from "react";
import { useFrame, useThree } from '@react-three/fiber';
import type { ReviewPin, ReviewPoint } from './ProjectReviews';
import {useSceneAssetProgress} from './lib/scene-asset-progress';
import { WorkspaceLoading } from './WorkspaceLoading';
import Scene3D, { type Scene3DHandle } from "./3DScene";
import ResilientCanvas from "./ResilientCanvas";
import { useSceneQuality } from './hooks/useSceneQuality';
import { renderResolution } from './lib/render-resolution';
import { PreviewEffects, type RenderView } from './PreviewEffects';
import {ScenePreparation,useScenePreparing} from './ScenePreparation';
import type {SceneWorkProgress} from './lib/scene-work-queue';
import { FurnitureSuspended } from './lib/furniture-quality'
import { SceneRenderOptimizations } from './lib/render-policy';

const PhotorealisticPreview = dynamic(() => import('./PhotorealisticPreview'), { ssr: false })

type Props = Omit<ComponentProps<typeof Scene3D>, "ref" | "panelPortal" | "showLightControls"> & {
    sceneRef: Ref<Scene3DHandle>;
    previewRevision?: string | number;
    /** Public viewers stage geometry and assets without waiting on every GPU shader. */
    prewarmShaders?: boolean;
    suspended?: boolean;
    photorealistic?: boolean;
    onExitPhotorealistic?: () => void;
    reviewPins?: ReviewPin[];
    onReviewPoint?: (point: ReviewPoint) => void;
    onReviewPinClick?: (id: string) => void;
};

function ReviewPoints3D({ pins, onPoint, onPinClick }: {
    pins?: ReviewPin[]; onPoint?: (point: ReviewPoint) => void; onPinClick?: (id: string) => void;
}) {
    const { gl, camera } = useThree()
    useEffect(() => {
        if (!onPoint) return
        const canvas = gl.domElement
        const ray = new Raycaster()
        const plane = new Plane(new Vector3(0, 1, 0), 0)
        const capture = (event: PointerEvent) => {
            if (event.button !== 0) return
            event.stopPropagation()
            event.preventDefault()
            const rect = canvas.getBoundingClientRect()
            ray.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
                1 - (event.clientY - rect.top) / rect.height * 2), camera)
            const hit = ray.ray.intersectPlane(plane, new Vector3())
            if (hit && Math.max(Math.abs(hit.x), Math.abs(hit.z)) <= 10000) onPoint({ x: hit.x, z: hit.z })
        }
        canvas.addEventListener('pointerdown', capture, true)
        return () => canvas.removeEventListener('pointerdown', capture, true)
    }, [camera, gl, onPoint])
    return pins?.map(pin => <Html key={pin.id} position={[pin.x, 0.08, pin.z]} center zIndexRange={[40, 10]}>
        <button type="button" aria-label={`Show comment: ${pin.body}`} onClick={() => onPinClick?.(pin.id)}
            className={`grid size-8 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-white shadow ${pin.draft ? 'bg-blue-700 ring-2 ring-blue-200' : 'bg-neutral-900'}`}>
            <MapPin size={17} aria-hidden />
        </button>
    </Html>)
}

function FirstSceneFrame({ onReady }: { onReady: () => void }) {
    const isPreparing = useScenePreparing();
    const scheduled = useRef(false);
    const frame = useRef<number | null>(null);
    useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current) }, []);
    useFrame(() => {
        if (scheduled.current || isPreparing()) return;
        scheduled.current = true;
        frame.current = requestAnimationFrame(() => { if (!isPreparing()) onReady(); else scheduled.current = false; });
    });
    return null;
}

export default function EditorPreview(props: Props) {
    const [showLightControls, setShowLightControls] = useState(false);
    // A plan-only session should never initialize WebGL or fetch furniture.
    // After first use, keep the camera mounted while the canvas is suspended.
    const [opened, setOpened] = useState(!props.suspended)
    if (!props.suspended && !opened) setOpened(true)
    if (props.suspended && !opened) return null
    // Reset readiness and camera together; React discards callbacks from old sessions.
    return <FloorPreview key={JSON.stringify([props.activeFloorId, props.viewMode, props.previewRevision])} {...props} showLightControls={showLightControls} toggleLightControls={() => setShowLightControls(value => !value)} />;
}

function FloorPreview({ sceneRef, suspended = false, photorealistic, onExitPhotorealistic, previewRevision, prewarmShaders = true, showLightControls, toggleLightControls, reviewPins, onReviewPoint, onReviewPinClick, ...sceneProps }: Props & {showLightControls: boolean; toggleLightControls: () => void}) {
    void previewRevision;
    const panelPortal = useRef<HTMLDivElement>(null);
    const capture = useRef<RenderView | null>(null)
    const renderView = useCallback<RenderView>(view => capture.current?.(view), [])
    const [rendered, setRendered] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const onError = () => setFailure('Could not prepare this floor.');
    const floorName = sceneProps.floors.find(floor => floor.id === sceneProps.activeFloorId)?.label ?? 'selected floor';
    const [preparation,setPreparation]=useState({busy:true});
    const previewRoot = useRef<HTMLDivElement>(null);
    // Progress is internal: do not rerender the Canvas for every queued batch.
    const onPreparation=useCallback((state:SceneWorkProgress)=>{
        if (previewRoot.current) {
            previewRoot.current.dataset.scenePending = String(state.pending);
            previewRoot.current.dataset.sceneCompleted = String(state.completed);
        }
        setPreparation(current=>current.busy===state.busy?current:{busy:state.busy});
    },[]);
    const gpuFrame = useRef<import('./WebGPUReview').GPUFrame | null>(null)
    const [gpuReview, setGpuReview] = useState<ReturnType<Scene3DHandle['pathTracingSource']> | null>(null);
    const restorePreview = useCallback(() => {
        if (typeof sceneRef === 'object') sceneRef?.current?.restorePreview()
    }, [sceneRef])
    const [requestedQuality, , preference] = useSceneQuality();
    const optimize = useContext(SceneRenderOptimizations);
    const [degraded, setDegraded] = useState(false);
    const quality = degraded ? 'performance' : requestedQuality;
    const onContextLoss = useCallback(() => setDegraded(true), []);
    const assetProgress=useSceneAssetProgress();
    // Once the first scene is drawn, distance-driven asset requests must not
    // suspend the canvas or trigger global shader preparation again.
    const loadingAssets=assetProgress.active;
    const initialAssets = !rendered && loadingAssets;
    const initialLoaded = rendered ? 0 : assetProgress.loaded;
    const frameLoop = sceneProps.walkMode || process.env.NEXT_PUBLIC_EDITOR_DEMAND_RENDERING === '0' ? "always" : "demand";
    const height = sceneProps.activeFp.roomHeight;
    const multipleFloors = sceneProps.viewMode !== 'single' && sceneProps.floors.filter(f => f.visible).length > 1;
    const { activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed } = sceneProps
    // Only committed scene inputs belong in the tracer revision. Inspection overrides
    // and pointer guides affect the editor, but do not change the Solid geometry.
    const traceRevision = useMemo(() => [activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed, quality],
        [activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed, quality])
    // Geometry batches prepare their own changes. The draw guard handles light
    // topology; moving or resizing furniture must not recompile every floor.
    const shaderRevision=useMemo(()=>[quality,showTextures], [quality,showTextures])
    const cameraOptions = useMemo(() => ({
        position: [height * 3, height * 4, height * 4] as [number, number, number],
        fov: 45, near: 0.1, far: 500,
    }), [height])
    const canTrace = !suspended && !preparation.busy && rendered && !sceneProps.interactiveMode &&
        !sceneProps.cutoutDrawInProgress && (sceneProps.inspection ?? 'solid') === 'solid'
    return (
        <div ref={previewRoot} className="relative size-full" aria-busy={!rendered||preparation.busy} data-scene-rendered={rendered} data-scene-preparing={preparation.busy} data-scene-lights-enabled={sceneConfig?.lightsEnabled!==false} data-scene-assets={loadingAssets} data-scene-loaded={assetProgress.loaded} data-scene-sun-enabled={sceneConfig?.sunToolEnabled??false} data-scene-weather={sceneConfig?.weather??"fair"} data-scene-time={sceneConfig?.sunTimeOfDay??12} data-scene-heading={sceneConfig?.sunCompassHeading??180} data-scene-temperature={sceneConfig?.sunTemperatureK??"auto"}>
            <ResilientCanvas
                onContextLoss={onContextLoss}
                // ANGLE's info-log query can synchronize the GPU for seconds even
                // after successful compilation. Keep detailed diagnostics opt-in.
                onCreated={({gl})=>{gl.debug.checkShaderErrors=process.env.NEXT_PUBLIC_DEBUG_SHADERS==='1'}}
                frameloop="never"
                shadows={quality === 'performance' ? false : 'percentage'}
                gl={{
                    antialias: quality !== 'performance',
                    toneMapping: ACESFilmicToneMapping,
                    toneMappingExposure: 1.04,
                    alpha: false,
                    powerPreference: 'high-performance',
                    stencil: true,
                    depth: true,
                    preserveDrawingBuffer: false
                }}
                dpr={sceneProps.walkMode && quality === 'balanced' ? 1 : renderResolution(quality, optimize && multipleFloors)}
                camera={cameraOptions}
                style={{ width: '100%', height: '100%', background: '#EFEFEC', display: 'block' }}
                onWheel={e => e.stopPropagation()}
                resize={{ scroll: false, debounce: { scroll: 50, resize: 0 } }}
            >
                {!suspended && !photorealistic && <ReviewPoints3D pins={reviewPins} onPoint={onReviewPoint} onPinClick={onReviewPinClick} />}
                <Suspense fallback={null}>
                    <ScenePreparation key={attempt} onError={onError} onProgress={onPreparation} assets={initialAssets} loaded={initialLoaded} revision={shaderRevision} frameLoop={frameLoop} suspended={suspended} prewarmShaders={prewarmShaders}>
                    <FurnitureSuspended.Provider value={suspended}>
                    <Scene3D ref={sceneRef} panelPortal={panelPortal} quality={quality} {...sceneProps} renderView={renderView} showLightControls={showLightControls} allowFurnitureBatches={!photorealistic && sceneProps.allowFurnitureBatches !== false} />
                    <PreviewEffects auto={preference === 'auto' && !degraded && !photorealistic && !suspended} multipleFloors={multipleFloors} gpuFrame={gpuFrame} quality={photorealistic ? 'performance' : quality} capture={capture} />
                    </FurnitureSuspended.Provider>
                    <FirstSceneFrame onReady={() => setRendered(true)} />
                    </ScenePreparation>
                </Suspense>
            </ResilientCanvas>
            {photorealistic && canTrace && typeof sceneRef === 'object' && sceneRef &&
                <PhotorealisticPreview sceneRef={sceneRef} revision={traceRevision} loadingAssets={loadingAssets} onExit={onExitPhotorealistic} />}
            <AnimatePresence>{failure ? <div key="failure" role="alert" className="absolute inset-0 z-[1001] grid place-content-center gap-3 bg-white/95 p-6 text-center">
                <p>{failure}</p><button type="button" onClick={() => { setFailure(null); setRendered(false); setAttempt(value => value + 1); }}>Retry floor preview</button>
            </div> : (!rendered || preparation.busy) && <WorkspaceLoading key="skeleton" label={`Loading 3D preview · ${floorName}…`} />}</AnimatePresence>
            {sceneProps.inspection && <div key={sceneProps.inspection} aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#EFEFEC] opacity-0 motion-safe:animate-[inspection-fade_300ms_ease-out]" />}
            <style>{'@keyframes inspection-fade { from { opacity: .62 } to { opacity: 0 } }'}</style>
            {rendered && !suspended && !photorealistic && typeof sceneRef === 'object' && sceneRef && !gpuReview &&
                <button className="absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-md border bg-white px-3 py-1 text-xs" type="button"
                    onClick={() => {
                        const source = sceneRef.current?.pathTracingSource()
                        if (source) setGpuReview(source)
                    }}>WebGPU editor</button>}
            {gpuReview && !suspended && !photorealistic &&
                <WebGPUReviewPanel floor={activeFp} source={gpuReview} frame={gpuFrame} restorePreview={restorePreview} onClose={() => setGpuReview(null)} />}
            <div ref={panelPortal} className="pointer-events-none absolute inset-0" />
            {(sceneProps.onChangeFloor || sceneProps.onChangeObject) && !photorealistic && <button
                type="button" aria-label="Show light icons" aria-pressed={showLightControls}
                title={showLightControls ? 'Hide light icons' : 'Show light icons'}
                onClick={toggleLightControls}
                className={`absolute right-3 z-20 inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 ${walkMode ? 'top-16' : 'top-3'} ${showLightControls ? 'border-neutral-800 bg-neutral-900 text-white hover:bg-neutral-800' : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'}`}>
                {showLightControls ? <Lightbulb size={14} aria-hidden="true" /> : <LightbulbOff size={14} aria-hidden="true" />}
                Light icons
            </button>}
        </div>
    );
}
