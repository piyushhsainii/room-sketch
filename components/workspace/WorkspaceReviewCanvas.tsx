"use client"

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import EditorPreview from './EditorPreview'
import type { Scene3DHandle } from './3DScene'
import type { DesignDocument } from '@/mcp/document'
import { getFloorContentBounds } from '@/lib/helpers'
import type { CameraView } from './lib/camera'
import type { ReviewView } from './lib/workspace-review-views'
import { OverviewWallBatches, SceneRenderOptimizations } from './lib/render-policy'

const BenchmarkEditor = lazy(() => import('./FloorPlanEditor'))

type Input = { benchmarkEditor?: boolean; document: DesignDocument; floor: string; view: ReviewView; benchmarkLegacy?: boolean; benchmarkDisableFurnitureBatches?: boolean; benchmarkDisableWallBatches?: boolean }

export function WorkspaceReviewCanvas({ allowBenchmark = false }: { allowBenchmark?: boolean }) {
    const [input, setInput] = useState<Input | null>(null)
    const scene = useRef<Scene3DHandle>(null)
    const root = useRef(null)
    const viewport = useRef<HTMLElement>(null)
    const floor = input?.document.projectFloorPlan.floors.find(item => item.id === input.floor)
    const view = input?.view
    const camera = useMemo(() => floor && view ? reviewCamera(floor, view) : undefined, [floor, view])

    useEffect(() => {
        const bridge = {
            load: (next: Input) => {
                scene.current = null
                setInput(next)
            },
            ready: () => !!scene.current?.getCurrentView() &&
                !!viewport.current?.querySelector('[data-scene-rendered="true"][data-scene-preparing="false"]'),
            assets: () => scene.current?.reviewAssets(),
            capture: () => camera && scene.current?.renderReview(camera),
            oblique: () => allowBenchmark && camera && scene.current?.flyTo(camera),
        }
        const target = window as Window & { roomSketchReview?: typeof bridge }
        target.roomSketchReview = bridge
        return () => { delete target.roomSketchReview }
    }, [camera, allowBenchmark])

    if (!input || !floor) return null
    const plan = input.document.projectFloorPlan
    const exterior = input.view === 'exterior'
    const interior = input.view === 'eye_level'
    if (allowBenchmark && input.benchmarkEditor) {
        return <main ref={viewport} className="fixed inset-0">
            <Suspense fallback={null}>
                <BenchmarkEditor initialView="3d" initialProjectFloorPlan={plan}
                    initialSceneConfig={input.document.sceneConfig} />
            </Suspense>
        </main>
    }
    return <main ref={viewport} className="fixed inset-0 overflow-hidden bg-[#e5e5e5]">
        <SceneRenderOptimizations.Provider value={!allowBenchmark || !input.benchmarkLegacy}>
        <OverviewWallBatches.Provider value={allowBenchmark && input.benchmarkDisableWallBatches !== undefined
            ? !input.benchmarkDisableWallBatches : undefined}>
        <EditorPreview key={input.floor + input.view} sceneRef={scene} exportRootRef={root} floors={plan.floors}
            activeFloorId={floor.id} activeFp={floor.state} sceneConfig={input.document.sceneConfig}
            viewMode={exterior ? 'stacked-full' : 'single'} showUnderlay={false}
            inspection={interior || exterior ? 'solid' : 'cutaway'} roof={exterior ? plan.roof : undefined}
            allowFurnitureBatches={!allowBenchmark || !input.benchmarkDisableFurnitureBatches} designed={!!plan.styleProfile} cutoutDrawInProgress={false} />
        </OverviewWallBatches.Provider>
        </SceneRenderOptimizations.Provider>
    </main>
}

function reviewCamera(floor: DesignDocument['projectFloorPlan']['floors'][number], view: ReviewView): CameraView {
    const bounds = getFloorContentBounds(floor.state)
    const cx = bounds ? (bounds.minX + bounds.maxX) / 2 : 0
    const cz = bounds ? (bounds.minZ + bounds.maxZ) / 2 : 0
    const span = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 6) : 6
    const base = { id: view, label: view }
    if (view === 'eye_level') {
        // Stair-room centres can put the camera inside a flight or its railing.
        const room = floor.state.rooms.find(r => /foyer|entrance|welcome|lobby/i.test(r.label))
            ?? floor.state.rooms.find(r => /spine|corridor|hallway/i.test(r.label))
            ?? [...floor.state.rooms].filter(r => !/stair|landing/i.test(r.label)).sort((a, b) => b.width * b.depth - a.width * a.depth)[0]
            ?? floor.state.rooms[0]
        if (room) return { ...base, position: [room.x + room.width * .24, 1.6, room.z + room.depth * .74],
            target: [room.x + room.width * .68, 1.4, room.z + room.depth * .28] }
        return { ...base, position: [cx, 1.6, cz + 1.5], target: [cx, 1.6, cz - 1.5] }
    }
    return view === 'cutaway'
        ? { ...base, position: [cx + span * .84, span * 1.2, cz + span * .92], target: [cx, .5, cz] }
        : { ...base, position: [cx + span * .9, span * .63, cz + span * 1.32], target: [cx, floor.state.roomHeight, cz] }
}
