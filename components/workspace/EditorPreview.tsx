"use client";

import dynamic from 'next/dynamic'
import { ACESFilmicToneMapping } from 'three';

import { Suspense, useCallback, useContext, useEffect, useRef, useState, type ComponentProps, type Ref } from "react";
import { useFrame } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { WorkspaceLoading } from './WorkspaceLoading';
import Scene3D, { type Scene3DHandle } from "./3DScene";
import ResilientCanvas from "./ResilientCanvas";
import { useSceneQuality } from './hooks/useSceneQuality';
import { renderResolution } from './lib/render-resolution';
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
    const [requestedQuality] = useSceneQuality();
    const optimize = useContext(SceneRenderOptimizations);
    const [degraded, setDegraded] = useState(false);
    const quality = degraded ? 'performance' : requestedQuality;
    const onContextLoss = useCallback(() => setDegraded(true), []);
    const loadingAssets = useProgress(state => state.active);
    const frameLoop = sceneProps.walkMode || sceneProps.interactiveMode || process.env.NEXT_PUBLIC_EDITOR_DEMAND_RENDERING === '0' ? "always" : "demand";
    const height = sceneProps.activeFp.roomHeight;
    const multipleFloors = sceneProps.viewMode !== 'single' && sceneProps.floors.filter(f => f.visible).length > 1;
    return (
        <div className="relative size-full">
            <ResilientCanvas
                onContextLoss={onContextLoss}
                frameloop={suspended ? 'never' : frameLoop}
                shadows={quality === 'performance' ? false : 'percentage'}
                gl={{
                    antialias: quality !== 'performance',
                    toneMapping: ACESFilmicToneMapping,
                    toneMappingExposure: sceneProps.designed ? 1.04 : 0.84,
                    alpha: false,
                    powerPreference: 'high-performance',
                    stencil: true,
                    depth: true,
                    preserveDrawingBuffer: false
                }}
                dpr={sceneProps.walkMode && quality === 'balanced' ? 1 : renderResolution(quality, optimize && multipleFloors)}
                camera={{
                    position: [
                        height * 3,
                        height * 4,
                        height * 4
                    ],
                    fov: 45, near: 0.1, far: 500
                }}
                style={{ width: '100%', height: '100%', background: '#EFEFEC', display: 'block' }}
                onWheel={e => e.stopPropagation()}
                resize={{ scroll: false, debounce: { scroll: 50, resize: 0 } }}
            >
                <Suspense fallback={null}>
                    <Scene3D ref={sceneRef} panelPortal={panelPortal} quality={quality} {...sceneProps} />
                    <FirstSceneFrame onReady={() => setRendered(true)} />
                </Suspense>
            </ResilientCanvas>
            {photorealistic && !suspended && rendered && !loadingAssets && !sceneProps.walkMode && !sceneProps.interactiveMode
                && (sceneProps.inspection ?? 'solid') === 'solid' && !sceneProps.cutoutDrawInProgress
                && typeof sceneRef === 'object' && sceneRef && <PhotorealisticPreview
                    sceneRef={sceneRef} onExit={onExitPhotorealistic}
                    revision={[sceneProps.activeFp, sceneProps.floors, sceneProps.sceneConfig, sceneProps.viewMode,
                        sceneProps.activeFloorId, sceneProps.inspectionFloors, sceneProps.floorSpacing, sceneProps.showTextures,
                        sceneProps.roof, quality]} />}
            {photorealistic && !sceneProps.walkMode && (sceneProps.interactiveMode || sceneProps.cutoutDrawInProgress ||
                (sceneProps.inspection ?? 'solid') !== 'solid') && <p role="status" className="pointer-events-none absolute bottom-3 left-3 rounded bg-white px-3 py-2 text-xs">
                    Standard rendering is active. Return to Solid view and exit editing to resume path tracing.
                </p>}
            {(!rendered || loadingAssets) && <WorkspaceLoading label={loadingAssets ? 'Loading scene assets…' : 'Preparing 3D preview…'} />}
            {sceneProps.inspection && <div key={sceneProps.inspection} aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#EFEFEC] opacity-0 motion-safe:animate-[inspection-fade_300ms_ease-out]" />}
            <style>{'@keyframes inspection-fade { from { opacity: .62 } to { opacity: 0 } }'}</style>
            <div ref={panelPortal} className="pointer-events-none absolute inset-0" />
        </div>
    );
}
