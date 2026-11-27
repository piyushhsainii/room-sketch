"use client";

import { ACESFilmicToneMapping } from 'three';

import { useRef, type ComponentProps, type Ref } from "react";
import Scene3D, { type Scene3DHandle } from "./3DScene";
import ResilientCanvas from "./ResilientCanvas";
import { useSceneQuality } from './hooks/useSceneQuality';

type Props = Omit<ComponentProps<typeof Scene3D>, "ref" | "panelPortal"> & {
    sceneRef: Ref<Scene3DHandle>;
};

export default function EditorPreview({ sceneRef, ...sceneProps }: Props) {
    const panelPortal = useRef<HTMLDivElement>(null);
    const [quality] = useSceneQuality();
    // Keep continuous rendering available while validating the demand path.
    const demandEnabled = process.env.NEXT_PUBLIC_EDITOR_DEMAND_RENDERING === "1" ||
        (process.env.NODE_ENV === "development" &&
            new URLSearchParams(globalThis.location?.search).get("render") === "demand");
    const frameLoop = demandEnabled && !sceneProps.walkMode && !sceneProps.interactiveMode
        ? "demand"
        : "always";
    const height = sceneProps.activeFp.roomHeight;
    return (
        <div className="relative size-full">
            <ResilientCanvas
                frameloop={frameLoop}
                shadows={quality === 'performance' ? false : 'percentage'}
                gl={{
                    antialias: quality !== 'performance',
                    toneMapping: ACESFilmicToneMapping,
                    toneMappingExposure: sceneProps.designed ? 1.04 : 0.84,
                    alpha: false,
                    powerPreference: sceneProps.walkMode ? 'high-performance' : 'low-power',
                    stencil: true,
                    depth: true,
                    preserveDrawingBuffer: true
                }}
                dpr={quality === 'performance' || (sceneProps.walkMode && quality === 'balanced') ? 1 : quality === 'high' ? [1, 2] : [1, 1.5]}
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
                <Scene3D ref={sceneRef} panelPortal={panelPortal} quality={quality} {...sceneProps} />
            </ResilientCanvas>
            {sceneProps.inspection && <div key={sceneProps.inspection} aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#EFEFEC] opacity-0 motion-safe:animate-[inspection-fade_300ms_ease-out]" />}
            <style>{'@keyframes inspection-fade { from { opacity: .62 } to { opacity: 0 } }'}</style>
            <div ref={panelPortal} className="pointer-events-none absolute inset-0" />
        </div>
    );
}
