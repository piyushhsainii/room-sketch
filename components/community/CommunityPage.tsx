"use client";

import { ArrowRight, LayoutTemplate, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { dashboardTheme } from "@/components/dashboard/dashboard-theme";

interface CommunityProject {
    id: string;
    name: string;
    thumbnail_url: string | null;
    star_count: number;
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
    fontFamily: dashboardTheme.font,
    "--community-canvas": dashboardTheme.canvas,
    "--community-surface": dashboardTheme.surface,
    "--community-chip": dashboardTheme.surfaceChip,
    "--community-border": dashboardTheme.border,
    "--community-text": dashboardTheme.textPrimary,
    "--community-muted": dashboardTheme.textMuted,
    "--community-danger": dashboardTheme.dangerText,
    "--community-danger-soft": dashboardTheme.dangerSoft,
} as CSSProperties;

const focus = "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--community-text)]";
const button = `inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${focus}`;
const primaryButton = `${button} border-[var(--community-text)] bg-[var(--community-text)] text-white hover:bg-neutral-700`;
const secondaryButton = `${button} border-[var(--community-border)] bg-[var(--community-surface)] hover:bg-[var(--community-chip)]`;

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
        <div style={themeStyle} className="min-h-screen bg-[var(--community-canvas)] text-[var(--community-text)]">
            <header className="border-b border-[var(--community-border)] bg-[var(--community-surface)]">
                <div className="mx-auto flex min-h-16 max-w-[1272px] items-center justify-between gap-3 px-4 sm:px-9">
                    <Link href="/" className={`flex items-center gap-1.5 rounded-lg text-[17px] font-semibold tracking-[-0.04em] ${focus}`}>
                        <Image src="/room-sketch-logo-removebg-preview.png" width={36} height={36} alt="" />
                        roomsketch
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
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-5">
                        {projects.map(project => (
                            <li key={project.id} className="min-w-0"><CommunityCard project={project} /></li>
                        ))}
                    </ul>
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
                    <Link href="/projects/new" className={primaryButton}>Start designing <ArrowRight size={16} aria-hidden="true" /></Link>
                </section>
            </main>
        </div>
    );
}

function CommunityCard({ project }: { project: CommunityProject }) {
    return (
        <Link
            href={`/community/${project.id}`}
            prefetch={false}
            className={`group block overflow-hidden rounded-2xl border border-[var(--community-border)] bg-[var(--community-surface)] shadow-[0_1px_2px_rgb(0_0_0/3%)] transition-shadow hover:shadow-[0_4px_12px_rgb(0_0_0/6%)] ${focus}`}
        >
            <div className="grid aspect-[4/3] place-items-center overflow-hidden border-b border-[var(--community-border)] bg-[var(--community-chip)]">
                {project.thumbnail_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={project.thumbnail_url} alt="" loading="lazy" className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
                ) : (
                    <LayoutTemplate size={28} className="text-[var(--community-muted)]" aria-hidden="true" />
                )}
            </div>
            <div className="p-4">
                <h2 className="truncate text-sm font-semibold">{project.name}</h2>
                <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[var(--community-muted)]">
                    <span className="flex min-w-0 items-center gap-2">
                        {project.author_avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={project.author_avatar_url} alt="" loading="lazy" className="size-5 shrink-0 rounded-full object-cover" />
                        ) : (
                            <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--community-chip)] text-[10px] font-medium">
                                {project.author_name.charAt(0).toUpperCase()}
                            </span>
                        )}
                        <span className="truncate">{project.author_name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1" aria-label={`${project.star_count} ${project.star_count === 1 ? "star" : "stars"}`}>
                        <Star size={14} aria-hidden="true" /> {project.star_count}
                    </span>
                </div>
                <span className="mt-3 flex items-center gap-1.5 text-xs font-medium">
                    View in 3D <ArrowRight size={14} aria-hidden="true" className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-focus-visible:translate-x-0.5" />
                </span>
            </div>
        </Link>
    );
}
