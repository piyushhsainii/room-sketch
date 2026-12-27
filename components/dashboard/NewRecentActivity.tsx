'use client';

import { useState } from 'react';
import ui from './Dashboard.module.css';
import { Search, Plus, ArrowRight } from 'lucide-react';
import { ProjectGallery } from './ProjectGallery';
import type { ProjectCardUpdate } from './ProjectCard';
import type { GalleryProject } from './project-card.data';
import type { ActiveFeature } from '@/components/sidebar/Sidebar';
import { useGatedCreate } from '@/lib/hooks/useGatedCreate';
import styles from './ProjectCard.module.css';

const VISIBLE_LIMIT = 8;
export default function RecentActivity({ projects, loading, error, onRetry, onRenameProject,
  onArchiveProject, onDeleteProject, onUpdateProject, onCreateNew, onBrowseTemplates, onNavigate,
}: {
  projects: GalleryProject[]; loading: boolean; error: string | null; onRetry: () => void;
  onRenameProject: (id: string, name: string) => void;
  onArchiveProject: (id: string) => void; onDeleteProject: (id: string) => void | Promise<void>;
  onUpdateProject?: (id: string, patch: ProjectCardUpdate) => void;
  onCreateNew: () => void; onBrowseTemplates: () => void; onNavigate: (feature: ActiveFeature) => void;
}) {
  const { guard, atProjectLimit, plan } = useGatedCreate();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const term = query.trim().toLowerCase();
  const name = (project: GalleryProject) => project.name || 'Untitled';
  const results = projects.filter(project => name(project).toLowerCase().includes(term));
  // The projects endpoint returns newest first.
  if (sort === 'oldest') results.reverse();
  if (sort === 'name') results.sort((a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }));
  const preview = !term && sort === 'newest';

  return <section className={styles.recent} aria-label="Project library" tabIndex={-1}>
    <header className={ui.toolbar}>
      <h2>{preview ? 'Recent projects' : term ? 'Search results' : 'All projects'}</h2>
      {!!projects.length && <div>
        <label>
          <Search size={17} aria-hidden />
          <input type="search" aria-label="Search projects" placeholder="Search projects"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }} />
        </label>
        <select aria-label="Sort projects" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>}
    </header>
    {atProjectLimit && plan && !loading && !error && projects.length > 0 && <div className={styles.quota}>
      <span>You&apos;ve used {plan.projectsUsed}/{plan.projectLimit} projects on the {plan.planLabel} plan.</span>
      <a href="/pricing" className={styles.button}>Upgrade</a>
    </div>}
    <ProjectGallery projects={preview ? results.slice(0, VISIBLE_LIMIT) : results} loading={loading} error={error} onRetry={onRetry}
      empty={term ? <><h3>No matching projects</h3><button type="button" className={styles.button} onClick={() => setQuery('')}>Clear search</button></> : <><h3>No projects yet</h3><p>Start your first floor plan or explore a template.</p><div className={styles.emptyActions}>
        <button type="button" className={styles.button} data-variant="primary" onClick={() => guard(onCreateNew)}><Plus aria-hidden="true" />Create new project</button>
        <button type="button" className={styles.button} onClick={onBrowseTemplates}>Browse templates</button>
      </div></>}
      cardProps={project => ({ onRename: name => onRenameProject(project.id, name),
        onArchive: () => onArchiveProject(project.id), onDelete: () => onDeleteProject(project.id), onUpdate: patch => onUpdateProject?.(project.id, patch),
      })}
    />
    {!loading && !error && preview && projects.length > VISIBLE_LIMIT && <div className={styles.moreProjects}>
      <button type="button" className={styles.button} data-variant="ghost" onClick={() => onNavigate('collections')}>+{projects.length - VISIBLE_LIMIT} more in Collections <ArrowRight aria-hidden="true" /></button>
    </div>}
  </section>;
}
