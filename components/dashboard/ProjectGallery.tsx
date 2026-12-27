'use client';
import { AnimatePresence, LayoutGroup, motion, MotionConfig, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { ProjectCard, ProjectCardSkeleton, type ProjectCardProps } from './ProjectCard';
import type { GalleryProject } from './project-card.data';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

export function ProjectGallery({ projects, loading = false, error, onRetry, empty, cardProps }: {
  projects: GalleryProject[]; loading?: boolean; error?: string | null; onRetry?: () => void;
  empty?: ReactNode; cardProps?: (project: GalleryProject) => Omit<ProjectCardProps, 'project'>;
}) {
  const reduced = useReducedMotion();
  if (error && !loading) return <div className={styles.empty}><p role="alert" className={styles.error}>{error}</p>{onRetry && <button type="button" className={styles.button} onClick={onRetry}>Try again</button>}</div>;
  if (!loading && !projects.length) return <div className={styles.empty}>{empty ?? <><h3>No projects yet</h3><p>Create a floor plan to get started.</p></>}</div>;
  return <MotionConfig reducedMotion="user" transition={timing.spring}>
    <LayoutGroup id="project-gallery">
    <ul className={styles.gallery} aria-label="Floor plan projects" aria-busy={loading}>
    <AnimatePresence mode="popLayout" initial={true}>
      {loading ? Array.from({ length: 6 }, (_, index) => <motion.li key={`skeleton-${index}`} className="pointer-events-none z-10" exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .2 }}><ProjectCardSkeleton /></motion.li>) :
      projects.map((project, index) => <motion.li key={project.id} layout={!reduced} initial={index < timing.entranceLimit ? { opacity: 0, y: reduced ? 0 : timing.rise } : false} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale, transition: { duration: timing.standard, delay: 0 } }} transition={{ layout: { duration: reduced ? 0 : timing.layout, ease: 'easeInOut' }, opacity: { duration: timing.standard, delay: reduced ? 0 : Math.min(index, timing.entranceLimit - 1) * timing.stagger }, y: { duration: timing.standard, delay: Math.min(index, timing.entranceLimit - 1) * timing.stagger, ease: timing.entrance }, scale: { duration: timing.standard } }}>
        <ProjectCard project={project} {...cardProps?.(project)} />
      </motion.li>)}
    </AnimatePresence>
    </ul>
    </LayoutGroup>
  </MotionConfig>;
}
