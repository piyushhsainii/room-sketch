'use client'
import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";
import { PublicFloorPlan2D } from "@/components/dashboard/PublicFloorPlan2d";
import { DEFAULT_FP, DEFAULT_SCENE_CONFIG } from "@/components/workspace/lib/constants";
import type { ShareProject } from "@/components/workspace/lib/getShareProject";
import SceneErrorBoundary from "@/components/workspace/objects/error-boundary";
import { sceneJSONToFloorPlanState } from "@/lib/workspace/floorPlanConvertor";
import { DEFAULT_ROOF, type Floor, type ProjectFloorPlan, type RoofConfig } from "@/components/workspace/lib/floor-data";
import { SceneJSON } from "@/types/workspace";
import dynamic from 'next/dynamic';
import {WorkspaceLoading} from '@/components/workspace/WorkspaceLoading';
import Link from "next/link";
import { ArrowLeft, Layers, MessageSquare } from "lucide-react";
import { dashboardTheme } from "@/components/dashboard/dashboard-theme";
import { menuButton } from "@/components/ui/editor-menu-theme";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import * as THREE from "three"
import type { Scene3DHandle } from '@/components/workspace/3DScene'
import { ProjectReviews } from '@/components/workspace/ProjectReviews'
import { FloatingMenu } from '@/components/ui/FloatingMenu'
import { RoofControls } from '@/components/ui/RoofControls'
import { WeatherControl } from '@/components/ui/WeatherControl'
import { CompactInspectionModes } from '@/components/workspace/CompactInspectionModes'
import type { InspectionMode } from '@/components/workspace/mesh/inspection-wall'
import type { SceneConfig } from '@/components/workspace/lib/scene-config'
import { hasFloorContent, projectPreviewUrl } from '@/lib/workspace/project-preview'
import { migrateToMultiFloor } from '@/components/workspace/lib/migrateToMultiFloor'
import type { FloorPlanState } from '@/components/workspace/lib/constants'
import { isFloorRoofVisible, setRoofVisibility } from '@/components/workspace/lib/roof-settings'

const EditorPreview=dynamic(()=>import('@/components/workspace/EditorPreview'),{ssr:false,loading:()=> <WorkspaceLoading label="Loading 3D viewer…"/>});

const controlButton = menuButton + " border border-neutral-200 bg-white hover:bg-neutral-100";

const SPLIT_BREAKPOINT = '(min-width: 768px)';
const MIN_SPLIT = 25;
const MAX_SPLIT = 75;

function subscribeSplitOrientation(onChange: () => void) {
    const media = window.matchMedia(SPLIT_BREAKPOINT);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
}

function SplitLayout({ split, plan, preview }: { split: boolean; plan: ReactNode; preview: ReactNode }) {
    const [ratio, setRatio] = useState(50);
    const container = useRef<HTMLDivElement>(null);
    const drag = useRef<{ pointerId: number; position: number; ratio: number; available: number } | null>(null);
    const horizontal = useSyncExternalStore(subscribeSplitOrientation, () => window.matchMedia(SPLIT_BREAKPOINT).matches, () => true);
    const clamp = (value: number) => Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, value));
    const layoutStyle = split ? { '--plan-share': `${ratio}fr`, '--preview-share': `${100 - ratio}fr` } as CSSProperties : undefined;

    return <div ref={container} style={layoutStyle} className={`grid size-full min-h-0 min-w-0 bg-neutral-200 ${split
        ? 'grid-cols-1 grid-rows-[minmax(0,var(--plan-share))_10px_minmax(0,var(--preview-share))] md:grid-cols-[minmax(0,var(--plan-share))_10px_minmax(0,var(--preview-share))] md:grid-rows-1'
        : 'grid-cols-1 grid-rows-1'}`}>
        {plan}
        {split && <div role="separator" aria-label="Resize 2D and 3D panes" aria-controls="shared-floor-plan"
            aria-orientation={horizontal ? 'vertical' : 'horizontal'} aria-valuemin={MIN_SPLIT} aria-valuemax={MAX_SPLIT}
            aria-valuenow={Math.round(ratio)} aria-valuetext={`${Math.round(ratio)}% 2D and ${100 - Math.round(ratio)}% 3D`}
            tabIndex={0} title="Drag to resize · Double-click to reset"
            className="group relative z-10 flex min-h-0 min-w-0 touch-none select-none items-center justify-center bg-neutral-200 hover:bg-neutral-300 focus-visible:bg-neutral-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-700 cursor-row-resize md:cursor-col-resize"
            onPointerDown={event => {
                if (event.button !== 0 || !container.current) return;
                const bounds = container.current.getBoundingClientRect();
                const available = horizontal ? bounds.width - event.currentTarget.offsetWidth : bounds.height - event.currentTarget.offsetHeight;
                if (available <= 0) return;
                drag.current = { pointerId: event.pointerId, position: horizontal ? event.clientX : event.clientY, ratio, available };
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={event => {
                const active = drag.current;
                if (!active || active.pointerId !== event.pointerId) return;
                const position = horizontal ? event.clientX : event.clientY;
                setRatio(clamp(active.ratio + (position - active.position) / active.available * 100));
            }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
            onLostPointerCapture={() => { drag.current = null; }}
            onDoubleClick={() => setRatio(50)}
            onKeyDown={event => {
                const decrease = horizontal ? 'ArrowLeft' : 'ArrowUp';
                const increase = horizontal ? 'ArrowRight' : 'ArrowDown';
                const next = event.key === decrease ? ratio - 5 : event.key === increase ? ratio + 5
                    : event.key === 'Home' ? MIN_SPLIT : event.key === 'End' ? MAX_SPLIT : undefined;
                if (next === undefined) return;
                event.preventDefault();
                setRatio(clamp(next));
            }}>
            <span aria-hidden="true" className="pointer-events-none h-1 w-10 rounded-full bg-neutral-400 group-hover:bg-neutral-600 md:h-10 md:w-1" />
        </div>}
        {preview}
    </div>;
}

function ViewToggle<T extends string>({
    label, value, onChange, options,
}: {
    label: string;
    value: T;
    onChange: (value: T) => void;
    options: { value: T; label: string; title?: string }[];
}) {
    return (
        <div role="group" aria-label={label} className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100 p-0.5">
            {options.map(option => (
                <button
                    key={option.value}
                    type="button"
                    aria-pressed={option.value === value}
                    onClick={() => onChange(option.value)}
                    title={option.title}
                    className={menuButton + " min-h-8 rounded-[9px] text-xs aria-pressed:bg-white aria-pressed:text-neutral-950 aria-pressed:shadow-xs hover:text-neutral-950 " +
                        (option.value === value ? "font-semibold" : "text-neutral-600")}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}

function BuilderBadge({ builder }: { builder: NonNullable<ShareProject['builder']> }) {
    const [avatarFailed, setAvatarFailed] = useState(false)
    return <div className="flex min-w-0 items-center gap-2 text-neutral-700">
        {builder.avatar_url && !avatarFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={builder.avatar_url} alt="" onError={() => setAvatarFailed(true)} className="size-7 shrink-0 rounded-full object-cover" />
        ) : (
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-neutral-100 text-xs font-semibold">
                {(builder.full_name ?? '?').charAt(0).toUpperCase()}
            </span>
        )}
        <span className="truncate text-xs"><span className="text-neutral-500">Built by </span>{builder.full_name ?? 'RoomSketch user'}</span>
    </div>
}

export default function ShareView({ token, initialData }: { token?: string; initialData: ShareProject }) {

    const data = initialData
    const preview = { src: projectPreviewUrl(data, token ? { token } : { public: true }), alt: `${data.project_name} floorplan preview` }

    // ── Convert to a full multi-floor wrapper ─────────────────────────────
    // floorplan_editor_state is the real, live save the editor writes on
    // every change — { projectFloorPlan, sceneConfig }, per context.md §8.
    // scene_json is a derived single-floor snapshot that lags behind it
    // (context.md §7: "scene_json is derived from the active floor only").
    // Prefer the real state; only fall back to scene_json → migrateToMultiFloor()
    // for old rows saved before floorplan_editor_state existed.
    const converted = useMemo(() => {
        const editorState = data.floorplan_editor_state as
            | { projectFloorPlan?: ProjectFloorPlan; floorPlanState?: FloorPlanState; sceneConfig?: Partial<SceneConfig> }
            | null
            | undefined

        try {
            if (editorState?.projectFloorPlan || editorState?.floorPlanState) {
                return {
                    projectFloorPlan: migrateToMultiFloor(editorState.projectFloorPlan ?? editorState.floorPlanState!),
                    sceneConfig: editorState.sceneConfig ?? DEFAULT_SCENE_CONFIG,
                }
            }
        } catch {
            // Older or incomplete editor saves can still have a valid derived scene.
        }

        // Legacy row — no floorplan_editor_state yet.
        try {
            return data.scene_json ? sceneJSONToFloorPlanState(data.scene_json as SceneJSON) : null
        } catch {
            return null
        }
    }, [data.floorplan_editor_state, data.scene_json])

    const projectFloorPlan: ProjectFloorPlan | null = converted?.projectFloorPlan ?? null
    const [roof, setRoof] = useState<RoofConfig>(() => projectFloorPlan?.roof ?? DEFAULT_ROOF)
    const [sceneConfig, setSceneConfig] = useState<SceneConfig>(() => ({ ...DEFAULT_SCENE_CONFIG, ...converted?.sceneConfig }))
    const changeScene = useCallback((patch: Partial<SceneConfig>) => setSceneConfig(current => ({ ...current, ...patch })), [])
    const [showTextures, setShowTextures] = useState(true)
    const [inspection, setInspection] = useState<InspectionMode>(projectFloorPlan?.roof?.visible ? 'cutaway' : 'solid')

    const [view, setView] = useState<'2d' | 'split' | '3d'>('split')
    const [walkMode, setWalkMode] = useState(false)

    const [floors, setFloors] = useState<Floor[]>(() => [...(projectFloorPlan?.floors ?? [])]
        .sort((a, b) => a.order - b.order)
        .map(floor => ({ ...floor, visible: floor.visible !== false, state: { ...DEFAULT_FP, ...floor.state } })))
    const [activeFloorId, setActiveFloorId] = useState<string>(() => {
        const selected = floors.find(floor => floor.id === projectFloorPlan?.activeFloorId && floor.visible && hasFloorContent(floor.state))
        return (selected ?? floors.find(floor => floor.visible && hasFloorContent(floor.state)) ?? floors.find(floor => floor.visible) ?? floors[0])?.id ?? ''
    })
    const [viewMode, setViewMode] = useState<ProjectFloorPlan['viewMode']>('single')
    const [showUnderlay, setShowUnderlay] = useState(false)

    const scene3DRef = useRef<Scene3DHandle>(null)
    const exportRootRef = useRef<THREE.Group>(null)

    const activeFloor = floors.find(f => f.id === activeFloorId) ?? floors[0] ?? null
    const fp = activeFloor?.state ?? null
    const show3D = view !== '2d'
    const show2D = view !== '3d'

    const changeRoof = (next: RoofConfig) => {
        if (floors.some(floor => isFloorRoofVisible(next, floor.id) && !isFloorRoofVisible(roof, floor.id))) {
            setInspection('solid')
        }
        setRoof(next)
    }

    const previewRoof = () => {
        setRoof(current => setRoofVisibility(current, true, floors.map(floor => floor.id)))
        setInspection('solid')
        if (floors.filter(floor => floor.visible).length > 1) setViewMode('stacked-full')
        setWalkMode(false)
    }

    // Fixture power changes are local to this viewer session. No project save
    // or geometry-selection handlers are exposed to the shared scene.
    const changeFloorLighting = useCallback((floorId: string, update: (current: FloorPlanState) => FloorPlanState) => {
        setFloors(current => current.map(floor => floor.id === floorId ? { ...floor, state: update(floor.state) } : floor))
    }, [])

    const [panelOpen, setPanelOpen] = useState(false);
    const dockRef = useRef<HTMLDivElement>(null);
    const panelButton = useRef<HTMLButtonElement>(null);
    const panelTitle = "Client reviews";

    const exitWalk = useCallback(() => {
        setWalkMode(false);
        dockRef.current?.querySelector('button')?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        if (!walkMode && !panelOpen) return;

        function onEscape(event: KeyboardEvent) {
            if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
            event.preventDefault();
            if (walkMode) {
                exitWalk();
                return;
            }
            setPanelOpen(false);
            panelButton.current?.focus({ preventScroll: true });
        }

        window.addEventListener("keydown", onEscape);
        return () => window.removeEventListener("keydown", onEscape);
    }, [walkMode, panelOpen, exitWalk]);

    return (
        <div className="fixed inset-0 flex flex-col" style={{
            background: dashboardTheme.canvas,
            color: dashboardTheme.textPrimary,
            fontFamily: dashboardTheme.font,
        }}>
            <header className="z-10 shrink-0 border-b border-neutral-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-3 py-2.5 sm:px-5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
                        {!token && <RoomSketchLogo variant="mark" width={24} className="hidden sm:block" />}
                        <Link href={token ? "/" : "/community"} className={menuButton + " px-1"}>
                            {token ? (
                                <RoomSketchLogo width={112} />
                            ) : (
                                <><ArrowLeft size={16} aria-hidden="true" /> Community</>
                            )}
                        </Link>
                        <h1 title={data.project_name} className="min-w-0 truncate border-l border-neutral-200 pl-3 text-sm font-semibold sm:text-base">
                            {data.project_name}
                        </h1>
                        {floors.length > 1 && (
                            <div className="relative min-w-0 max-w-full">
                                <Layers size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-500" />
                                <select
                                    aria-label="Floor"
                                    value={activeFloorId}
                                    onChange={event => setActiveFloorId(event.target.value)}
                                    className="min-h-10 max-w-full rounded-xl border border-neutral-200 bg-white pr-2 pl-9 text-sm hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-neutral-900"
                                >
                                    {[...floors]
                                        .sort((a, b) => a.order - b.order)
                                        .filter(floor => floor.visible !== false)
                                        .map(floor => (
                                            <option key={floor.id} value={floor.id}>{floor.label}</option>
                                        ))}
                                </select>
                            </div>
                        )}
                    </div>
                    {data.builder && (data.builder.full_name || data.builder.avatar_url) && <BuilderBadge builder={data.builder} />}
                    {token && <button type="button" ref={panelButton} onClick={() => setPanelOpen(open => !open)}
                        aria-expanded={panelOpen} aria-controls="viewer-panel"
                        className={controlButton + " aria-expanded:bg-neutral-100"}>
                        <MessageSquare size={16} aria-hidden="true" />
                        {panelTitle}
                    </button>}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-3 py-2 sm:px-5">
                    {fp && <ViewToggle
                        label="Project view"
                        value={view}
                        onChange={next => {
                            if (next === "2d") setWalkMode(false);
                            setView(next);
                        }}
                        options={[
                            { value: "2d", label: "2D Plan" },
                            { value: "split", label: "Split" },
                            { value: "3d", label: "3D View" },
                        ]}
                    />}

                    {show3D && floors.length > 1 && (
                        <ViewToggle
                            label="Floor display"
                            value={viewMode}
                            onChange={setViewMode}
                            options={[
                                { value: "single", label: "Single", title: "Only the selected floor" },
                                { value: "stacked", label: "Stacked", title: "All floors, others dimmed" },
                                { value: "stacked-full", label: "Stacked (full)", title: "All floors, full opacity" },
                            ]}
                        />
                    )}

                    {show3D && floors.length > 1 && viewMode === "single" && (
                        <button type="button" className={controlButton + " aria-pressed:bg-neutral-100"}
                            aria-pressed={showUnderlay} onClick={() => setShowUnderlay(enabled => !enabled)}
                            title="Show the floor directly below, faded">
                            Underlay
                        </button>
                    )}

                    {show3D && !walkMode && fp && <RoofControls roof={roof} floors={floors} activeFloorId={activeFloorId}
                        onChange={changeRoof} inspection={inspection} onPreviewRoof={previewRoof} visibilityOnly />}

                    {fp && <div ref={dockRef} className="sm:ml-auto">
                        <FloatingMenu walkMode={walkMode} interactiveMode={false}
                            onToggleWalkMode={() => {
                                if (walkMode) exitWalk();
                                else { if (!show3D) setView('3d'); setWalkMode(true); }
                            }}
                            showFurniture={sceneConfig.showFurniture} onToggleShowFurniture={() => setSceneConfig(current => ({ ...current, showFurniture: !current.showFurniture }))}
                            showLabels={sceneConfig.showLabels} onToggleShowLabels={() => setSceneConfig(current => ({ ...current, showLabels: !current.showLabels }))}
                            showTextures={showTextures} onToggleShowTextures={() => setShowTextures(current => !current)}
                            lightsEnabled={sceneConfig.lightsEnabled !== false} onToggleLights={() => setSceneConfig(current => ({ ...current, lightsEnabled: current.lightsEnabled === false }))} />
                    </div>}
                </div>
            </header>

            <main className="relative min-h-0 flex-1">
                {panelOpen && token && (
                    <aside id="viewer-panel" aria-label={panelTitle}
                        className="absolute top-3 right-3 bottom-3 z-20 h-fit max-h-[calc(100%-1.5rem)] w-[min(360px,calc(100%-1.5rem))] space-y-4 overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-4 shadow-lg sm:top-4 sm:right-4">
                        <ProjectReviews token={token} floors={floors} activeFloorId={activeFloorId} />
                    </aside>
                )}
                {!fp ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-50 p-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={preview.src} alt={preview.alt} className="min-h-0 max-h-full max-w-full flex-1 object-contain" />
                        <p className="text-sm text-neutral-600">An interactive 3D model is unavailable for this project.</p>
                    </div>
                ) : (
                    <SplitLayout split={view === 'split'}
                        plan={show2D && <section id="shared-floor-plan" aria-label="2D floor plan" className="relative isolate min-h-0 min-w-0 overflow-hidden bg-neutral-50">
                            <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-600 shadow-sm">2D Plan</span>
                            <PublicFloorPlan2D key={activeFloorId} fp={fp} showFurniture={sceneConfig.showFurniture} showLabels={sceneConfig.showLabels} />
                        </section>}
                        preview={<section aria-label="3D preview" hidden={!show3D} className="relative isolate min-h-0 min-w-0 bg-[#EFEFEC]">
                            <SceneErrorBoundary fallback={<p role="status" className="p-6 text-sm text-neutral-600">The 3D view is unavailable. You can still open the 2D floor plan.</p>}>
                                <EditorPreview sceneRef={scene3DRef} exportRootRef={exportRootRef} activeFp={fp}
                                    suspended={!show3D} activeFloorId={activeFloor?.id??''} floors={floors} showUnderlay={showUnderlay}
                                    viewMode={viewMode} selectedId={null} sceneConfig={sceneConfig} walkMode={walkMode}
                                    onExitWalk={exitWalk} interactiveMode={false} cutoutDrawInProgress={false}
                                    prewarmShaders={false}
                                    showTextures={showTextures} inspection={inspection} onChangeFloor={changeFloorLighting}
                                    roof={roof} designed={!!projectFloorPlan?.styleProfile}/>
                            </SceneErrorBoundary>
                            {show3D && !walkMode && <div className="absolute left-3 top-3 z-20"><CompactInspectionModes mode={inspection} onMode={setInspection} shortcutsEnabled={false} /></div>}
                            {show3D && <div className="absolute bottom-3 left-3 z-20"><WeatherControl config={sceneConfig} onChange={changeScene} shortcutsEnabled={!walkMode} /></div>}
                        </section>}/>
                )}

                {walkMode && (
                    <p role="status" className="pointer-events-none absolute bottom-20 left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-center text-xs text-neutral-700 shadow-sm">
                        WASD or arrows to move · Click the scene to look around · Scroll to zoom · Esc to exit
                    </p>
                )}

            </main>
        </div>
    )
}
