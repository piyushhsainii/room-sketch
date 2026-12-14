'use client';

import { Clock, Plus, ArrowRight } from 'lucide-react';
import { ProjectGallery } from './ProjectGallery';
import type { ProjectCardUpdate } from './ProjectCard';
import type { GalleryProject } from './project-card.data';
import type { ActiveFeature } from '@/components/sidebar/Sidebar';
import { useGatedCreate } from '@/lib/hooks/useGatedCreate';
import styles from './ProjectCard.module.css';

const VISIBLE_LIMIT = 8;
export default function RecentActivity({ projects, loading, error, onRetry, onOpenProject, onRenameProject,
  onArchiveProject, onDeleteProject, onUpdateProject, onCreateNew, onBrowseTemplates, onNavigate,
}: {
  projects: GalleryProject[]; loading: boolean; error: string | null; onRetry: () => void;
  onOpenProject: (id: string) => void; onRenameProject: (id: string, name: string) => void;
  onArchiveProject: (id: string) => void; onDeleteProject: (id: string) => void | Promise<void>;
  onUpdateProject?: (id: string, patch: ProjectCardUpdate) => void;
  onCreateNew: () => void; onBrowseTemplates: () => void; onNavigate: (feature: ActiveFeature) => void;
}) {
  const { guard, atProjectLimit, plan } = useGatedCreate();
  return <section className={styles.recent} aria-label="Recent projects" tabIndex={-1}>
    <header className={styles.header}><h2><Clock aria-hidden="true" />Recent Activity</h2></header>
    {atProjectLimit && plan && !loading && !error && projects.length > 0 && <div className={styles.quota}>
      <span>You&apos;ve used {plan.projectsUsed}/{plan.projectLimit} projects on the {plan.planLabel} plan.</span>
      <a href="/pricing" className={styles.button}>Upgrade</a>
    </div>}
    <ProjectGallery projects={projects.slice(0, VISIBLE_LIMIT)} loading={loading} error={error} onRetry={onRetry}
      empty={<><h3>No projects yet</h3><p>Start your first floor plan or explore a template.</p><div className={styles.emptyActions}>
        <button type="button" className={styles.button} data-variant="primary" onClick={() => guard(onCreateNew)}><Plus aria-hidden="true" />Create new project</button>
        <button type="button" className={styles.button} onClick={onBrowseTemplates}>Browse templates</button>
      </div></>}
      cardProps={project => ({ onOpen: () => onOpenProject(project.id), onRename: name => onRenameProject(project.id, name),
        onArchive: () => onArchiveProject(project.id), onDelete: () => onDeleteProject(project.id), onUpdate: patch => onUpdateProject?.(project.id, patch),
      })}
    />
    {!loading && !error && projects.length > VISIBLE_LIMIT && <div className={styles.moreProjects}>
      <button type="button" className={styles.button} data-variant="ghost" onClick={() => onNavigate('collections')}>+{projects.length - VISIBLE_LIMIT} more in Collections <ArrowRight aria-hidden="true" /></button>
    </div>}
  </section>;
}
