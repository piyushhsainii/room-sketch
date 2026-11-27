"use client";

import { dashboardTheme as CLAY } from "@/components/dashboard/dashboard-theme";

import { useCallback, useEffect, useRef, useState } from "react";
import { useVisibleRefresh } from "@/lib/hooks/useVisibleRefresh";
import { Sidebar, type ActiveFeature } from "@/components/sidebar/Sidebar";
import QuickStart from "@/components/dashboard/QuickStart";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getCache, invalidateCache, isStale, setCache } from "@/lib/projectCache";
import { WorkspaceTemplate } from "./workspaceTemplates";
import DashboardHeader from "./DashboardHeader";
import RecentActivity from "./NewRecentActivity";
import SettingsPanel from "./SettingsPanel";
import CollectionsPanel from "./CollectionsPanel";
import { PlanId } from "@/lib/plan";

type InitialUser = { email: string };

interface DashboardClientProps {
  initialUser: InitialUser;
  initialPlan: PlanId;
}

export default function DashboardClient({ initialUser, initialPlan }: DashboardClientProps) {
  const [projects, setProjects] = useState<any>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const userEmail = initialUser.email;
  const plan = initialPlan;

  const [activeFeature, setActiveFeature] = useState<ActiveFeature>("3d_viewer");
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<"newest" | "oldest" | "name">("newest");
  const quickStartRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const projectMutation = useRef(0);
  const pendingMutations = useRef(0);

  const refreshProjects = useCallback(async (signal?: AbortSignal) => {
    if (pendingMutations.current > 0) return;
    const mutation = projectMutation.current;
    try {
      const res = await fetch("/api/projects", { method: "GET", cache: "no-store", signal });
      if (signal?.aborted || mutation !== projectMutation.current) return;
      if (res.status === 401) {
        setProjects([]);
        invalidateCache();
        router.refresh();
        return;
      }
      if (!res.ok) {
        setProjectsError("Failed to load projects.");
        return;
      }
      const body = await res.json();
      if (signal?.aborted || mutation !== projectMutation.current) return;
      setProjects(body.projects);
      setProjectsError(null);
      setCache({ projects: body.projects, me: { authed: true, email: userEmail, plan } });
    } catch {
      if (!signal?.aborted) setProjectsError("Failed to load projects.");
    } finally {
      if (!signal?.aborted) setProjectsLoading(false);
    }
  }, [router, userEmail, plan]);

  useEffect(() => {
    const cached = getCache();
    if (cached && !isStale() && cached.me.authed && cached.me.email === userEmail) {
      setProjects(cached.projects);
      setProjectsLoading(false);
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useVisibleRefresh(refreshProjects);

  function handleSignIn() {
    router.push("/login?redirectTo=/dashboard");
  }

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      invalidateCache();
      window.location.replace("/");
    }
  }

  async function handleRenameProject(projectId: string, newName: string) {
    projectMutation.current++;
    pendingMutations.current++;
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      });
      if (res.ok) {
        setProjects((prev: any) => {
          const next = prev.map((p: any) => (p.id === projectId ? { ...p, name: newName } : p));
          setCache({ projects: next, me: { authed: true, email: userEmail, plan } });
          return next;
        });
      }
    } catch (err) {
      console.error("Failed to rename project", err);
    } finally {
      pendingMutations.current--;
      window.dispatchEvent(new Event("roomsketch:projects-changed"));
    }
  }

  function handleNewProject() {
    router.push("/projects/new");
  }

  async function handleArchiveProject(projectId: string) {
    projectMutation.current++;
    pendingMutations.current++;
    const prev = projects;
    // optimistic: remove from the visible list immediately
    setProjects((p: any[]) => {
      const next = p.filter((proj) => proj.id !== projectId);
      setCache({ projects: next, me: { authed: true, email: userEmail, plan } });
      return next;
    });
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: true }),
      });
      if (!res.ok) throw new Error("Archive failed");
    } catch (err) {
      console.error("Failed to archive project", err);
      setProjects(prev); // rollback
      setCache({ projects: prev, me: { authed: true, email: userEmail, plan } });
    } finally {
      pendingMutations.current--;
      window.dispatchEvent(new Event("roomsketch:projects-changed"));
    }
  }

  async function handleDeleteProject(projectId: string) {
    projectMutation.current++;
    pendingMutations.current++;
    const prev = projects;
    setProjects((p: any[]) => {
      const next = p.filter((proj) => proj.id !== projectId);
      setCache({ projects: next, me: { authed: true, email: userEmail, plan } });
      return next;
    });
    try {
      const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
    } catch (err) {
      console.error("Failed to delete project", err);
      setProjects(prev); // rollback — card reappears if the server rejected it
      setCache({ projects: prev, me: { authed: true, email: userEmail, plan } });
    } finally {
      pendingMutations.current--;
      window.dispatchEvent(new Event("roomsketch:projects-changed"));
    }
  }

  function handleCreateFromTemplate(template: WorkspaceTemplate) {
    router.push(`/projects/new?${new URLSearchParams({ template: template.id })}`);
  }

  function renderContent() {
    if (activeFeature === "3d_viewer") {
      return (
        <div className="ra-content-pad">
          <DashboardHeader
            count={projects.length}
            loading={projectsLoading}
            sortMode={sortMode}
            onSortChange={setSortMode}
            onNewProject={handleNewProject}
          />
          <div ref={quickStartRef}>
            <QuickStart
              onCreateFromTemplate={handleCreateFromTemplate}
              onBlankCanvas={handleNewProject}
            />
          </div>
          <RecentActivity
            projects={projects}
            loading={projectsLoading}
            error={projectsError}
            onRetry={() => void refreshProjects()}
            onOpenProject={(id) => router.push(`/projects/${id}`)}
            onRenameProject={handleRenameProject}
            onArchiveProject={handleArchiveProject}
            onDeleteProject={handleDeleteProject}
            onCreateNew={handleNewProject}
            onBrowseTemplates={() => quickStartRef.current?.scrollIntoView({ behavior: "smooth" })}
            onNavigate={setActiveFeature}
          />
        </div>
      );
    }
    if (activeFeature === "collections") {
      return (
        <CollectionsPanel
          projects={projects}
          onOpenCollection={(id) => router.push(`/collections/${id}`)}
          onOpenStarredProject={(id) => router.push(`/community/${id}`)}
          onNavigate={setActiveFeature}
        />
      );
    }
    if (activeFeature === "settings") {
      return <SettingsPanel userEmail={userEmail} onNavigate={setActiveFeature} />;
    }
    return null;
  }

  return (
    <div
      className="ra-app"
      style={{
        display: "flex",
        minHeight: "100vh",
        background: CLAY.canvas,
        fontFamily: CLAY.font,
      }}
    >
      <style>{`
        .ra-sidebar-wrap {
          position: fixed;
          top: 0;
          bottom: 0;
          left: 0;
          width: 220px;
          z-index: 20;
        }
        .ra-main {
          margin-left: 220px;
          padding: 0;
        }
        .ra-app .ra-sidebar {
          transform: none;
        }
        .ra-app button:focus-visible, .ra-app a:focus-visible {
          outline: 2px solid #171717;
          outline-offset: 3px;
        }
        .ra-mobile-topbar {
          display: none;
        }
        .ra-content-pad {
          padding: 28px 36px 40px;
        }

        @media (max-width: 860px) {
          .ra-sidebar-wrap {
            position: fixed;
            top: 0;
            left: 0;
            height: 100%;
            z-index: 20;
            transform: translateX(${sidebarOpen ? "0" : "-100%"});
            transition: transform 220ms ease;
          }
          .ra-main {
            margin-left: 0;
          }
          .ra-mobile-topbar {
            display: flex;
          }
          .ra-content-pad {
            padding: 18px 16px 28px;
          }
        }
      `}</style>

      <div className="ra-sidebar-wrap">
        <Sidebar
          open={sidebarOpen}
          userEmail={userEmail}
          plan={plan}
          authed={true}
          activeFeature={activeFeature}
          onFeatureChange={(f: ActiveFeature) => {
            if (f === "community") {
              router.push("/community");
              return;
            }
            setActiveFeature(f);
            setSidebarOpen(false);
          }}
          onSignOut={handleSignOut}
          onSignIn={handleSignIn}
        />
      </div>

      {sidebarOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.22)",
            zIndex: 19,
          }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div
        className="ra-main"
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          transition: "margin-left 200ms ease",
        }}
      >
        {/* Mobile-only top bar: hamburger to open the drawer, since the
            sidebar has no other entry point once it's off-canvas. */}
        <div
          className="ra-mobile-topbar"
          style={{
            alignItems: "center",
            gap: 12,
            padding: "14px 16px",
            background: CLAY.surface,
            borderBottom: `1px solid ${CLAY.border}`,
            border: `1px solid ${CLAY.border}`,
            position: "sticky",
            top: 0,
            zIndex: 15,
          }}
        >
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}
            style={{
              width: 36, height: 36, borderRadius: "50%", border: `1px solid ${CLAY.border}`,
              background: CLAY.surfaceChip,
              boxShadow: "none",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", color: CLAY.textPrimary, flexShrink: 0,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          </button>
          <span style={{ fontSize: 14, fontWeight: 500, color: CLAY.textPrimary, fontFamily: CLAY.font }}>
            roomsketch
          </span>
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            overflowY: "auto",
          }}
        >
          {renderContent()}
        </div>
      </div>

    </div>
  );
}
