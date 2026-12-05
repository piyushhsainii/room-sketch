"use client";

import dynamic from 'next/dynamic'
import { ACESFilmicToneMapping } from 'three';

import { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type Ref } from "react";
import { useFrame } from '@react-three/fiber';
import {useSceneAssetProgress} from './lib/scene-asset-progress';
import { WorkspaceLoading } from './WorkspaceLoading';
import Scene3D, { type Scene3DHandle } from "./3DScene";
import ResilientCanvas from "./ResilientCanvas";
import { useSceneQuality } from './hooks/useSceneQuality';
import { renderResolution } from './lib/render-resolution';
import {ScenePreparation} from './ScenePreparation';
import type {SceneWorkProgress} from './lib/scene-work-queue';
import { SceneRenderOptimizations } from './lib/render-policy';

const PhotorealisticPreview = dynamic(() => import('./PhotorealisticPreview'), { ssr: false })

type Props = Omit<ComponentProps<typeof Scene3D>, "ref" | "panelPortal"> & {
    sceneRef: Ref<Scene3DHandle>;
    suspended?: boolean;
    photorealistic?: boolean;
    onExitPhotorealistic?: () => void;
};

function FirstSceneFrame({ onReady }: { onReady: () => void }) {
    const scheduled = useRef(false);
    const frame = useRef<number | null>(null);
    useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current) }, []);
    useFrame(() => {
        if (scheduled.current) return;
        scheduled.current = true;
        frame.current = requestAnimationFrame(onReady);
    });
    return null;
}

export default function EditorPreview({ sceneRef, suspended = false, photorealistic, onExitPhotorealistic, ...sceneProps }: Props) {
    const panelPortal = useRef<HTMLDivElement>(null);
    const [rendered, setRendered] = useState(false);
    const [preparation,setPreparation]=useState<SceneWorkProgress>({busy:true,completed:0,pending:0});
    const onPreparation=useCallback((state:SceneWorkProgress)=>setPreparation(current=>current.busy===state.busy&&current.pending===state.pending&&current.completed===state.completed?current:state),[]);
    const [requestedQuality] = useSceneQuality();
    const optimize = useContext(SceneRenderOptimizations);
    const [degraded, setDegraded] = useState(false);
    const quality = degraded ? 'performance' : requestedQuality;
    const onContextLoss = useCallback(() => setDegraded(true), []);
    const assetProgress=useSceneAssetProgress();
    const loadingAssets=assetProgress.active;
    const frameLoop = sceneProps.walkMode || sceneProps.interactiveMode || process.env.NEXT_PUBLIC_EDITOR_DEMAND_RENDERING === '0' ? "always" : "demand";
    const height = sceneProps.activeFp.roomHeight;
    const multipleFloors = sceneProps.viewMode !== 'single' && sceneProps.floors.filter(f => f.visible).length > 1;
    const { activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed } = sceneProps
    // Only committed scene inputs belong in the tracer revision. Inspection overrides
    // and pointer guides affect the editor, but do not change the Solid geometry.
    const traceRevision = useMemo(() => [activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed, quality],
        [activeFp, floors, sceneConfig, viewMode, activeFloorId, showTextures, roof, walkMode, designed, quality])
    // Adding/removing a floor changes the shared light shader topology. Existing
    // batches need warming too, before the next full draw (not just new meshes).
    const shaderRevision=useMemo(()=>[floors,activeFp,activeFloorId,viewMode,sceneProps.inspection,sceneProps.inspectionFloors,quality,showTextures,sceneConfig?.weather],
        [floors,activeFp,activeFloorId,viewMode,sceneProps.inspection,sceneProps.inspectionFloors,quality,showTextures,sceneConfig?.weather])
    const cameraOptions = useMemo(() => ({
        position: [height * 3, height * 4, height * 4] as [number, number, number],
        fov: 45, near: 0.1, far: 500,
    }), [height])
    const canTrace = !suspended && !preparation.busy && rendered && !sceneProps.interactiveMode &&
        !sceneProps.cutoutDrawInProgress && (sceneProps.inspection ?? 'solid') === 'solid'
    return (
        <div className="relative size-full" aria-busy={preparation.busy||loadingAssets} data-scene-batches={preparation.completed} data-scene-pending={preparation.pending} data-scene-assets={loadingAssets} data-scene-loaded={assetProgress.loaded} data-scene-sun-enabled={sceneConfig?.sunToolEnabled??false} data-scene-weather={sceneConfig?.weather??"fair"} data-scene-time={sceneConfig?.sunTimeOfDay??12} data-scene-heading={sceneConfig?.sunCompassHeading??180} data-scene-temperature={sceneConfig?.sunTemperatureK??"auto"}>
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
                <Suspense fallback={null}>
                    <ScenePreparation onProgress={onPreparation} assets={loadingAssets} loaded={assetProgress.loaded} revision={shaderRevision} frameLoop={frameLoop} suspended={suspended}>
                    <Scene3D ref={sceneRef} panelPortal={panelPortal} quality={quality} {...sceneProps} />
                    </ScenePreparation>
                    <FirstSceneFrame onReady={() => setRendered(true)} />
                </Suspense>
            </ResilientCanvas>
            {photorealistic && canTrace && typeof sceneRef === 'object' && sceneRef &&
                <PhotorealisticPreview sceneRef={sceneRef} revision={traceRevision} loadingAssets={loadingAssets} onExit={onExitPhotorealistic} />}
            {(!rendered || loadingAssets || preparation.busy) && <WorkspaceLoading label={loadingAssets ? 'Loading scene assets…' : preparation.busy ? `Preparing 3D scene · ${preparation.completed} batches complete…` : 'Rendering final 3D view…'} progress={preparation.pending ? preparation.completed/(preparation.completed+preparation.pending) : undefined} />}
            {sceneProps.inspection && <div key={sceneProps.inspection} aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#EFEFEC] opacity-0 motion-safe:animate-[inspection-fade_300ms_ease-out]" />}
            <style>{'@keyframes inspection-fade { from { opacity: .62 } to { opacity: 0 } }'}</style>
            <div ref={panelPortal} className="pointer-events-none absolute inset-0" />
        </div>
    );
}
