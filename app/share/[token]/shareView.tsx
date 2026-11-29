'use client'
import { PublicFloorPlan2D } from "@/components/dashboard/PublicFloorPlan2d";
import { DEFAULT_SCENE_CONFIG } from "@/components/workspace/lib/constants";
import type { ShareProject } from "@/components/workspace/lib/getShareProject";
import SceneErrorBoundary from "@/components/workspace/objects/error-boundary";
import { sceneJSONToFloorPlanState } from "@/lib/workspace/floorPlanConvertor";
import { Floor, ProjectFloorPlan } from "@/components/workspace/lib/floor-data";
import { SceneJSON } from "@/types/workspace";
import { Canvas } from "@react-three/fiber";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Footprints, Layers, MessageSquare, Settings2 } from "lucide-react";
import { dashboardTheme } from "@/components/dashboard/dashboard-theme";
import { menuButton } from "@/components/ui/editor-menu-theme";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three"
import Scene3D, { Scene3DHandle } from '@/components/workspace/3DScene'
import { ProjectReviews } from '@/components/workspace/ProjectReviews'
import { QualityControl } from '@/components/workspace/QualityControl'
import { useSceneQuality } from '@/components/workspace/hooks/useSceneQuality'

const controlButton = menuButton + " border border-neutral-200 bg-white hover:bg-neutral-100";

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

export default function ShareView({ token, initialData }: { token?: string; initialData: ShareProject }) {
    const [quality] = useSceneQuality()

    const data = initialData

    // ── Convert to a full multi-floor wrapper ─────────────────────────────
    // floorplan_editor_state is the real, live save the editor writes on
    // every change — { projectFloorPlan, sceneConfig }, per context.md §8.
    // scene_json is a derived single-floor snapshot that lags behind it
    // (context.md §7: "scene_json is derived from the active floor only").
    // Prefer the real state; only fall back to scene_json → migrateToMultiFloor()
    // for old rows saved before floorplan_editor_state existed.
    const converted = useMemo(() => {
        const editorState = data.floorplan_editor_state as
            | { projectFloorPlan?: ProjectFloorPlan; sceneConfig?: unknown }
            | null
            | undefined

        if (editorState?.projectFloorPlan) {
            return {
                projectFloorPlan: editorState.projectFloorPlan,
                sceneConfig: editorState.sceneConfig ?? DEFAULT_SCENE_CONFIG,
            }
        }

        // Legacy row — no floorplan_editor_state yet.
        return sceneJSONToFloorPlanState(data.scene_json as SceneJSON)
    }, [data.floorplan_editor_state, data.scene_json])

    const projectFloorPlan: ProjectFloorPlan | null = converted?.projectFloorPlan ?? null
    const sceneConfig = converted?.sceneConfig! ?? DEFAULT_SCENE_CONFIG

    const [view, setView] = useState<'2d' | '3d'>('3d')
    const [walkMode, setWalkMode] = useState(false)

    const [activeFloorId, setActiveFloorId] = useState<string>(
        projectFloorPlan?.activeFloorId ?? projectFloorPlan?.floors[0]?.id ?? ''
    )
    const [viewMode, setViewMode] = useState<ProjectFloorPlan['viewMode']>(
        projectFloorPlan?.viewMode ?? 'single'
    )
    const [showUnderlay, setShowUnderlay] = useState(projectFloorPlan?.showUnderlay ?? false)

    const scene3DRef = useRef<Scene3DHandle>(null)
    const exportRootRef = useRef<THREE.Group>(null)

    const floors: Floor[] = projectFloorPlan?.floors ?? []
    const activeFloor = floors.find(f => f.id === activeFloorId) ?? floors[0] ?? null
    const fp = activeFloor?.state ?? null

    const [panelOpen, setPanelOpen] = useState(false);
    const walkButton = useRef<HTMLButtonElement>(null);
    const panelButton = useRef<HTMLButtonElement>(null);
    const panelTitle = token ? "Client reviews" : "View settings";

    const exitWalk = useCallback(() => {
        setWalkMode(false);
        walkButton.current?.focus({ preventScroll: true });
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
                        <Link href={token ? "/" : "/community"} className={menuButton + " px-1"}>
                            {token ? (
                                <>
                                    <Image src="/room-sketch-logo-removebg-preview.png" width={32} height={32} alt="" />
                                    <span className="text-[17px] font-semibold tracking-[-0.04em]">roomsketch</span>
                                </>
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
                    <button type="button" ref={panelButton} onClick={() => setPanelOpen(open => !open)}
                        aria-expanded={panelOpen} aria-controls="viewer-panel"
                        className={controlButton + " aria-expanded:bg-neutral-100"}>
                        {token ? <MessageSquare size={16} aria-hidden="true" /> : <Settings2 size={16} aria-hidden="true" />}
                        {panelTitle}
                    </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-3 py-2 sm:px-5">
                    <ViewToggle
                        label="Project view"
                        value={view}
                        onChange={next => {
                            if (next === "2d") setWalkMode(false);
                            setView(next);
                        }}
                        options={[
                            { value: "3d", label: "3D View" },
                            { value: "2d", label: "2D Plan" },
                        ]}
                    />

                    {view === "3d" && floors.length > 1 && (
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

                    {view === "3d" && viewMode === "single" && (
                        <button type="button" className={controlButton + " aria-pressed:bg-neutral-100"}
                            aria-pressed={showUnderlay} onClick={() => setShowUnderlay(enabled => !enabled)}
                            title="Show the floor directly below, faded">
                            Underlay
                        </button>
                    )}

                    {view === "3d" && fp && (
                        <button type="button" ref={walkButton} aria-pressed={walkMode}
                            onClick={() => walkMode ? exitWalk() : setWalkMode(true)}
                            className={menuButton + " border border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-700 sm:ml-auto"}>
                            <Footprints size={15} aria-hidden="true" />
                            {walkMode ? "Exit Walk Mode" : "Walk Mode"}
                            {walkMode && <kbd aria-hidden="true" className="rounded border border-white/30 px-1 text-[10px] text-neutral-200">Esc</kbd>}
                        </button>
                    )}
                </div>
            </header>

            <main className="relative min-h-0 flex-1">
                {panelOpen && (
                    <aside id="viewer-panel" aria-label={panelTitle}
                        className="absolute top-3 right-3 bottom-3 z-20 h-fit max-h-[calc(100%-1.5rem)] w-[min(360px,calc(100%-1.5rem))] space-y-4 overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-4 shadow-lg sm:top-4 sm:right-4">
                        <QualityControl />
                        {token && <ProjectReviews token={token} floors={floors} activeFloorId={activeFloorId} />}
                    </aside>
                )}
                {!fp ? (
                    <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-neutral-600">
                        This floor plan isn’t available.
                    </p>
                ) : view === "3d" ? (
                    <Canvas
                        shadows={quality !== 'performance'}
                        frameloop="always"
                        gl={{
                            antialias: true,
                            alpha: false,
                            powerPreference: 'low-power',
                            stencil: true,
                            depth: true,
                            preserveDrawingBuffer: true,
                        }}
                        dpr={quality === 'performance' ? 1 : quality === 'high' ? [1, 2] : [1, 1.5]}
                        camera={{ position: [8, 10, 12], fov: 50, near: 0.1, far: 500 }}
                    >
                        <SceneErrorBoundary fallback={
                            <mesh>
                                <boxGeometry args={[0.001, 0.001, 0.001]} />
                            </mesh>
                        }>
                            <Suspense fallback={null}>
                                <Scene3D
                                    roof={projectFloorPlan?.roof}
                                    exportRootRef={exportRootRef}
                                    ref={scene3DRef}
                                    activeFp={fp}
                                    activeFloorId={activeFloor?.id ?? ''}
                                    floors={floors}
                                    showUnderlay={showUnderlay}
                                    viewMode={viewMode}
                                    selectedId={null}
                                    // @ts-ignore
                                    sceneConfig={sceneConfig}
                                    walkMode={walkMode}
                                    onExitWalk={exitWalk}
                                    interactiveMode={false}
                                />
                            </Suspense>
                        </SceneErrorBoundary>
                    </Canvas>
                ) : (
                    <PublicFloorPlan2D fp={fp} />
                )}

                {walkMode && (
                    <p role="status" className="pointer-events-none absolute bottom-4 left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-center text-xs text-neutral-700 shadow-sm">
                        WASD or arrows to move · Click the scene to look around · Scroll to zoom · Esc to exit
                    </p>
                )}

                {!walkMode && data.builder && (data.builder.full_name || data.builder.avatar_url) && (
                    <div className="pointer-events-none absolute bottom-4 right-4 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 shadow-sm">
                        {data.builder.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={data.builder.avatar_url} alt="" className="size-7 shrink-0 rounded-full object-cover" />
                        ) : (
                            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-neutral-100 text-xs font-semibold">
                                {(data.builder.full_name ?? "?").charAt(0).toUpperCase()}
                            </span>
                        )}
                        <div className="min-w-0">
                            <p className="text-[10px] text-neutral-600">Built by</p>
                            <p className="truncate text-xs font-semibold">{data.builder.full_name ?? "roomsketch user"}</p>
                        </div>
                    </div>
                )}
            </main>
        </div>
    )
}
