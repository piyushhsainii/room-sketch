"use client";

import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";
import { ArrowRight, LayoutTemplate } from "lucide-react";
import Link from "next/link";
import { ProjectGallery } from "@/components/dashboard/ProjectGallery";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import styles from "@/components/dashboard/ProjectCard.module.css";

interface CommunityProject {
    id: string;
    name: string;
    thumbnail_url: string | null;
    star_count: number;
    starred: boolean;
    updated_at: string;
    room_count?: number;
    area_m2?: number;
    author_name: string;
    author_avatar_url: string | null;
}

interface Cursor {
    cursor_stars: number;
    cursor_id: string;
}

interface ProjectPage {
    projects: CommunityProject[];
    nextCursor: Cursor | null;
}

const themeStyle = {
    fontFamily: "var(--pc-font)",
    "--community-canvas": "var(--pc-page)",
    "--community-surface": "var(--pc-card)",
    "--community-chip": "var(--pc-well)",
    "--community-border": "var(--pc-border)",
    "--community-text": "var(--pc-primary)",
    "--community-muted": "var(--pc-secondary)",
    "--community-danger": "var(--pc-danger)",
    "--community-danger-soft": "var(--pc-danger-bg)",
} as CSSProperties;

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pc-accent)]";
const secondaryButton = styles.button;

async function fetchPage(cursor: Cursor | null, signal?: AbortSignal): Promise<ProjectPage> {
    const params = new URLSearchParams();
    if (cursor) {
        params.set("cursor_stars", String(cursor.cursor_stars));
        params.set("cursor_id", cursor.cursor_id);
    }
    const response = await fetch(`/api/community/projects?${params}`, { cache: "no-store", signal });
    if (!response.ok) throw new Error("Couldn’t load community projects.");
    return response.json();
}

export default function CommunityPageClient() {
    const [projects, setProjects] = useState<CommunityProject[]>([]);
    const [cursor, setCursor] = useState<Cursor | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        fetchPage(null, controller.signal)
            .then(({ projects, nextCursor }) => {
                setProjects(projects);
                setCursor(nextCursor);
            })
            .catch(() => {
                if (!controller.signal.aborted) setError("Couldn’t load community projects.");
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [attempt]);

    async function loadMore() {
        if (!cursor || loadingMore) return;
        setLoadingMore(true);
        setError(null);
        try {
            const { projects, nextCursor } = await fetchPage(cursor);
            setProjects(previous => [...previous, ...projects]);
            setCursor(nextCursor);
        } catch {
            setError("Couldn’t load more projects. Try again.");
        } finally {
            setLoadingMore(false);
        }
    }

    function retry() {
        setError(null);
        setLoading(true);
        setAttempt(previous => previous + 1);
    }

    return (
        <div style={themeStyle} className={styles.canvas}>
            <header className="border-b border-[var(--community-border)] bg-[var(--community-surface)]">
                <div className="mx-auto flex min-h-16 max-w-[1272px] items-center justify-between gap-3 px-4 sm:px-9">
                    <Link href="/" className={`flex shrink-0 items-center rounded-lg ${focus}`}>
                        <RoomSketchLogo />
                    </Link>
                    <Link href="/dashboard" className={secondaryButton}>Open Dashboard</Link>
                </div>
            </header>

            <main className="mx-auto max-w-[1272px] px-4 pt-7 pb-10 sm:px-9 sm:pt-9">
                <div className="mb-7 border-b border-[var(--community-border)] pb-5">
                    <h1 className="text-2xl font-semibold tracking-[-0.04em]">Community</h1>
                    <p className="mt-1.5 text-sm text-[var(--community-muted)]">Browse public floor plans ranked by stars.</p>
                </div>

                {error && (
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--community-border)] bg-[var(--community-danger-soft)] px-4 py-3 text-sm text-[var(--community-danger)]">
                        <p role="alert">{error}</p>
                        {projects.length === 0 && (
                            <button type="button" onClick={retry} className={`${secondaryButton} text-[var(--community-text)]`}>Try again</button>
                        )}
                    </div>
                )}

                {loading && <p role="status" className="py-10 text-sm text-[var(--community-muted)]">Loading community projects…</p>}

                {!loading && !error && projects.length === 0 && (
                    <div className="rounded-2xl border border-[var(--community-border)] bg-[var(--community-surface)] px-6 py-12 text-center">
                        <LayoutTemplate size={24} className="mx-auto mb-3 text-[var(--community-muted)]" aria-hidden="true" />
                        <h2 className="font-semibold">No public projects yet</h2>
                        <p className="mt-1 text-sm text-[var(--community-muted)]">Publish a project from your dashboard to share it here.</p>
                    </div>
                )}

                {projects.length > 0 && (
                    <ProjectGallery projects={projects.map(project => ({ ...project, published: true }))} cardProps={project => ({ readOnly: true, href: `/community/${project.id}` })} />
                )}

                {cursor && (
                    <div className="mt-6 flex justify-center">
                        <button
                            type="button"
                            onClick={loadMore}
                            disabled={loadingMore}
                            className={`${secondaryButton} disabled:cursor-wait disabled:opacity-60`}
                        >
                            {loadingMore ? "Loading…" : "Load more"}
                        </button>
                    </div>
                )}

                <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--community-border)] bg-[var(--community-surface)] p-5 sm:p-6">
                    <div>
                        <h2 className="font-semibold">Design your own floor plan</h2>
                        <p className="mt-1 text-sm text-[var(--community-muted)]">Draw, furnish, and explore it in 3D.</p>
                    </div>
                    <Link href="/projects/new" className={styles.button} data-variant="primary">Start designing <ArrowRight size={16} aria-hidden="true" /></Link>
                </section>
            </main>
        </div>
    );
}
