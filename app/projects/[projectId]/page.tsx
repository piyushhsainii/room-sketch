"use client";

import { canApplyCommittedRevision } from '@/lib/live-agent/revision-refresh';
import { useAgentActivity } from '@/lib/live-agent/client';
import { projectBuild } from '@/lib/live-agent/watch-link';
import { liveAgentClientEnabled } from '@/lib/live-agent/types';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { FloorPlanState } from "@/components/workspace/lib/constants";
import type { ProjectFloorPlan } from "@/components/workspace/lib/floor-data";
import type { SceneConfig } from "@/components/workspace/lib/scene-config"
import { migrateToMultiFloor } from "@/components/workspace/lib/migrateToMultiFloor";
import { SaveAuthError } from "@/lib/workspace/save-auth-error";
import PageFailure from "@/components/ui/PageFailure";
import { editorLiveSync, ProjectRevisionControls } from "@/components/workspace/ProjectRevisionControls";
import { clearEditorDraft, getEditorDraft, saveEditorDraft, type EditorDraft, type EditorSnapshot } from "@/lib/workspace/editor-drafts";
import type { RevisionSummary } from "@/lib/workspace/revision-types";


const WorkspaceContainer = dynamic(
    () => import("@/components/workspace/WorkspaceContainer"),
    { ssr: false, loading: () => <ProjectLoading label="Opening workspace..." /> }
);

const FloorPlanEditor = dynamic(
    () => import("@/components/workspace/FloorPlanEditor"),
    { ssr: false, loading: () => <ProjectLoading label="Opening floor plan editor..." /> }
);

function ProjectLoading({ label }: { label: string }) {
    const reduced = useReducedMotion();
    return <motion.div role="status" aria-live="polite" exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .22 }} className="pointer-events-none fixed inset-0 z-50 flex min-h-screen flex-col gap-3 bg-neutral-50 p-4">
        <div aria-hidden="true" className="ra-skeleton h-12 w-full rounded-xl" />
        <div aria-hidden="true" className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="ra-skeleton hidden rounded-xl lg:block" />
            <div className="ra-skeleton min-h-[60vh] rounded-xl" />
            <div className="ra-skeleton hidden rounded-xl lg:block" />
        </div>
        <p className="text-center text-sm text-neutral-600">{label}</p>
    </motion.div>;
}

function ProjectLoadingHandoff({ loading = false, children }: { loading?: boolean; children?: ReactNode }) {
    return <>
        <AnimatePresence>{loading && <ProjectLoading key="project-loading" label="Loading floor plan..." />}</AnimatePresence>
        {children}
    </>;
}

export default function ProjectViewerPage() {
    const params = useParams<{ projectId: string }>();
    const router = useRouter();
    const revisionRef = useRef<string | null>(null);
    const dirtyRef = useRef(false);
    const editingVersion = useRef(0);
    const savingRef = useRef(false);
    const [loadedProject, setProject] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [errorStatus, setErrorStatus] = useState<number | null>(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [base, setBase] = useState<string | null>(null);
    const [dirty, setDirty] = useState(false);
    const [conflict, setConflict] = useState(false);
    const [draft, setDraft] = useState<EditorDraft>();
    const [recovered, setRecovered] = useState<EditorSnapshot>();
    const [highlights, setHighlights] = useState<RevisionSummary>();
    const [editorInstance, setEditorInstance] = useState(0);
    const latestDraft = useRef<EditorSnapshot>(undefined);
    const recoveredSource = useRef<EditorDraft>(undefined);
    const draftTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const projectId = params.projectId;
    const {runs,loaded:activityLoaded,error:activityError} = useAgentActivity();
    const [dismissedRun,setDismissedRun] = useState('');
    const [renderedProject,setRenderedProject] = useState('');
    const [draftChecked,setDraftChecked] = useState(false);
    const [openedAt] = useState(()=>Date.now());
    const run = projectBuild(runs,projectId,base,openedAt);
    const provisional = !loadedProject && errorStatus===404 && run?.id===projectId;
    const project = provisional ? {id:projectId} : loadedProject;
    const watching = run && run.id!==dismissedRun && !dirty && !draft && !conflict && !recovered &&
        (provisional || (draftChecked && editorLiveSync && run.project_id===projectId));
    useEffect(()=>{
        if (!navigator.locks || !liveAgentClientEnabled) return;
        let release:()=>void;
        const held=new Promise<void>(resolve=>{release=resolve;});
        void navigator.locks.request('roomsketch-watch:/projects/'+projectId,{mode:'shared'},()=>held);
        return ()=>release();
    },[projectId]);
    const currentProjectId = useRef(projectId);
    useLayoutEffect(() => {
        currentProjectId.current = projectId;
        return () => { currentProjectId.current = ''; };
    }, [projectId]);
    const loginHref = `/login?${new URLSearchParams({ redirectTo: `/projects/${params.projectId}` })}`;

    const trackDraft = useCallback((snapshot: EditorSnapshot, changed: boolean) => {
        dirtyRef.current = changed;
        editingVersion.current++;
        setDirty(changed);
        latestDraft.current = snapshot;
        clearTimeout(draftTimer.current);
        if (changed) draftTimer.current = setTimeout(() => {
            void saveEditorDraft(projectId, revisionRef.current, snapshot).catch(() => {});
        }, 700);
    }, [projectId]);

    const autoReload = useCallback(async (expected: string) => {
        const guard = () => ({base:revisionRef.current,dirty:dirtyRef.current,editingVersion:editingVersion.current,saving:savingRef.current});
        const before = guard();
        if (before.dirty || before.saving) return false;
        const response = await fetch(`/api/projects/${projectId}?view=editor`, {cache:'no-store'});
        if (!response.ok) return false;
        const body = await response.json();
        const saved = body.project ?? body;
        const revision = saved.floorplan_editor_state?.revision ?? null;
        if (currentProjectId.current !== projectId || !canApplyCommittedRevision(before,guard(),revision,expected)) return false;
        revisionRef.current = revision;
        setBase(revision);
        setProject(saved);
        setError(null);
        setErrorStatus(null);
        setDraftChecked(true);
        setRecovered(undefined);
        setHighlights(undefined);
        setRenderedProject(projectId);
        setEditorInstance(instance => instance+1);
        return true;
    }, [projectId]);

    const exitPlayback = useCallback(()=>{
        if (provisional) router.push('/dashboard');
        else if (run?.id) setDismissedRun(run.id);
    },[provisional,router,run?.id]);
    const finishPlayback = useCallback(()=>{
        if (!run?.committed_revision) return;
        void autoReload(run.committed_revision).then(applied=>{
            if (!applied && !provisional) setDismissedRun(run.id);
        }).catch(()=>{ if (!provisional) setDismissedRun(run.id); });
    },[autoReload,run?.committed_revision,run?.id,provisional]);

    useEffect(() => () => clearTimeout(draftTimer.current), [projectId]);

    useEffect(() => {
        if (!highlights) return;
        const timer = setTimeout(() => setHighlights(undefined), 4500);
        return () => clearTimeout(timer);
    }, [highlights]);

    useEffect(() => {
        let cancelled = false;
        const controller = new AbortController();
        async function load() {
            setLoading(true);
            setDraftChecked(false);
            setError(null);
            setErrorStatus(null);
            setProject(null);
            try {
                const res = await fetch(`/api/projects/${params.projectId}?view=editor`, { cache: "no-store", signal: controller.signal });
                if (cancelled) return;
                if (res.status === 401) {
                    setErrorStatus(401);
                    setError("Your session has expired. Sign in to reopen this project.");
                    router.replace(loginHref);
                    return;
                }
                if (!res.ok) {
                    setErrorStatus(res.status);
                    setError(res.status === 404 || res.status === 403
                        ? "This project may have been removed, or your account does not have access to it."
                        : "We could not load this project. Please try again in a moment.");
                    return;
                }
                const body = await res.json();
                if (cancelled) return;
                const loadedProject = body.project ?? body;
                revisionRef.current = loadedProject.floorplan_editor_state?.revision ?? null;
                setBase(revisionRef.current);
                dirtyRef.current = false;
                setDirty(false);
                setConflict(false);
                setRecovered(undefined);
                setDraft(undefined);
                setProject(loadedProject);
                if (editorLiveSync) {
                    void getEditorDraft(params.projectId).then(local => {
                        if (!cancelled && local) setDraft(local);
                    }).catch(() => {}).finally(()=>{if (!cancelled) setDraftChecked(true);});
                }
            } catch (err) {
                if (cancelled) return;
                console.error("Failed to load project:", err);
                if (!cancelled) setError("Failed to load project.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        if (params.projectId) void load();
        else setLoading(false);
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [params.projectId, router, loginHref, loadAttempt]);

    if (loading || (errorStatus===404 && liveAgentClientEnabled && !activityLoaded && !activityError)) {
        return (
            <ProjectLoadingHandoff loading />
        );
    }

    if ((error && !provisional) || !project) {
        return (
            <ProjectLoadingHandoff><PageFailure
                title={errorStatus === 401 ? "Sign in to open this project" : errorStatus === 404 || errorStatus === 403 ? "Project unavailable" : "Could not load this project"}
                message={error ?? "This project could not be found."}
                onRetry={() => setLoadAttempt(attempt => attempt + 1)}
                signInHref={errorStatus === 401 ? loginHref : undefined}
            /></ProjectLoadingHandoff>
        );
    }

    async function saveProject(projectFloorPlan: ProjectFloorPlan, cfg: SceneConfig) {
        savingRef.current = true;
        try {
        const prior = revisionRef.current;
        const started = Date.now();
        const res = await fetch("/api/workspace/floorplan-editor-state", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                project_id: project.id,
                base_revision: prior,
                state: { projectFloorPlan, sceneConfig: cfg },
            }),
        });
        if (res.status === 401) {
            throw new SaveAuthError();
        }
        const body = await res.json();
        if (!res.ok) {
            if (res.status === 409 && editorLiveSync) {
                setConflict(true);
                void saveEditorDraft(projectId, prior, { projectFloorPlan, sceneConfig: cfg }).catch(() => {});
            }
            throw new Error(body.error ?? "Save failed. Try again.");
        }
        revisionRef.current = body.revision;
        setBase(body.revision);
        if (editorLiveSync) {
            setDraft(undefined);
            void clearEditorDraft(projectId, prior, started).catch(() => {});
            const source = recoveredSource.current;
            if (source) void clearEditorDraft(projectId, source.base || null, source.savedAt, source.tabId ?? 'legacy').catch(() => {});
            recoveredSource.current = undefined;
        }
        return { projectId: project.id as string, revision: body.revision as string };
        } finally { savingRef.current = false; }
    }

    async function reload(changes?: RevisionSummary) {
        clearTimeout(draftTimer.current);
        if (editorLiveSync && dirty && latestDraft.current) {
            await saveEditorDraft(projectId, revisionRef.current, latestDraft.current);
        } else if (editorLiveSync) await clearEditorDraft(projectId, revisionRef.current).catch(() => {});
        setHighlights(changes);
        setLoadAttempt(attempt => attempt + 1);
    }

    async function saveCopy() {
        if (!latestDraft.current) throw new Error("The current draft is unavailable.");
        const response = await fetch("/api/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: `${String(project.name ?? "Project").slice(0, 113)} (copy)`, state: latestDraft.current }),
        });
        const body = await response.json();
        if (!response.ok || !body.project?.id) throw new Error(response.status === 402
            ? "Your plan has reached its project limit." : "Could not save a copy. Your edits are still open.");
        clearTimeout(draftTimer.current);
        await clearEditorDraft(projectId, revisionRef.current).catch(() => {});
        setConflict(false);
        router.push(`/projects/${body.project.id}`);
    }

    async function restoreRevision(revision: string | null) {
        const response = await fetch("/api/workspace/floorplan-editor-state", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_id: projectId, base_revision: revisionRef.current, restore_revision: revision }),
        });
        if (!response.ok) throw new Error(response.status === 409
            ? "The project changed again. Load the latest revision before restoring." : "Could not restore this revision.");
        await reload();
    }

    if (project.floorplan_editor_state || !project.floorplan_url) {
        const rawState = project.floorplan_editor_state as {
            projectFloorPlan?: ProjectFloorPlan;
            floorPlanState?: FloorPlanState;
            sceneConfig: SceneConfig;
        } | null;
        const initialPlan = recovered?.projectFloorPlan ?? rawState?.projectFloorPlan ??
            (rawState?.floorPlanState && migrateToMultiFloor(rawState.floorPlanState));

        return (
          <ProjectLoadingHandoff>
            <FloorPlanEditor
                key={`${projectId}/${editorInstance}`}
                projectId={project.id}
                initialView={renderedProject===projectId ? '3d' : undefined}
                playback={watching ? {run,provisional,onExit:exitPlayback,onFinish:finishPlayback} : undefined}
                initialProjectFloorPlan={initialPlan}
                initialSceneConfig={recovered?.sceneConfig ?? rawState?.sceneConfig}
                recoveredDraft={Boolean(recovered)}
                revisionHighlights={highlights?.entities}
                onRevisionDraft={editorLiveSync && !provisional ? trackDraft : undefined}
                onSave={provisional ? undefined : saveProject}
                onClose={() => router.push("/dashboard")}
            />
            {editorLiveSync && !provisional && !watching && <ProjectRevisionControls projectId={projectId} base={base} dirty={dirty} draft={draft}
                conflict={conflict} onCancelConflict={() => setConflict(false)} onCopy={saveCopy} onReload={reload} onAutoReload={autoReload}
                getSnapshot={() => latestDraft.current} onRestore={restoreRevision} onRecover={local => {
                    if (dirty && !window.confirm("Replace the current unsaved edits with the recovered draft?")) return;
                    revisionRef.current = local.base || null;
                    setBase(revisionRef.current);
                    recoveredSource.current = local;
                    dirtyRef.current = true;
                    editingVersion.current++;
                    setRecovered(local);
                    setDraft(undefined);
                    setEditorInstance(instance => instance + 1);
                }} onDismissDraft={local => {
                    void clearEditorDraft(projectId, local.base || null, local.savedAt, local.tabId ?? 'legacy').catch(() => {});
                    setDraft(undefined);
                }} />}
          </ProjectLoadingHandoff>
        );
    }

    // AI-extracted floor plan - original extraction flow, unchanged, out of
    // multi-floor scope per Phase 3 discussion.
    return (
        <ProjectLoadingHandoff><WorkspaceContainer
            projectId={project.id}
            floorplanUrl={project.floorplan_url}
            onExit={() => router.push("/dashboard")}
        /></ProjectLoadingHandoff>
    );
}
