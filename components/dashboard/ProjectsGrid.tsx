'use client';
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { ProjectGallery } from './ProjectGallery';
import type { GalleryProject } from './project-card.data';
import styles from './ProjectCard.module.css';
export { ProjectCard, ProjectCardSkeleton } from './ProjectCard';
export type { ProjectCardUpdate } from './ProjectCard';

type SortMode = 'newest' | 'oldest' | 'name';
export default function ProjectsGrid({ projects, loading, error, onRetry, onOpenProject, onRenameProject, onNewProject }: {
  projects: GalleryProject[]; loading: boolean; error: string | null; onRetry: () => void;
  onOpenProject: (id: string) => void; onRenameProject: (id: string, name: string) => void; onNewProject: () => void;
}) {
  const [sort, setSort] = useState<SortMode>('newest');
  const sorted = useMemo(() => [...projects].sort((a,b) => sort === 'name' ? (a.name || '').localeCompare(b.name || '') : (sort === 'newest' ? -1 : 1) * (new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime())), [projects, sort]);
  return <section className={styles.page} aria-label="Projects">
    <header className={styles.header}><h2>{loading ? 'Loading projects…' : `${projects.length} projects`}</h2>
      <select aria-label="Sort projects" value={sort} onChange={event => setSort(event.target.value as SortMode)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name (A–Z)</option></select>
      <button type="button" className={styles.button} data-variant="primary" onClick={onNewProject}><Plus aria-hidden="true" />New project</button>
    </header>
    <ProjectGallery projects={sorted} loading={loading} error={error} onRetry={onRetry} cardProps={project => ({ onOpen: () => onOpenProject(project.id), onRename: name => onRenameProject(project.id, name) })} />
  </section>;
}
