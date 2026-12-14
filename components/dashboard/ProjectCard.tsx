'use client';

import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { Archive, ArrowUpRight, Check, Lock, LockOpen, LayoutTemplate, MoreHorizontal, Info, Pencil, Share2, Star, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ShareDialog } from '../ui/ExportShareable';
import { isWorkspaceDraft, projectPreviewUrl } from '@/lib/workspace/project-preview';
import { ProjectActionTile } from './ProjectActionTile';
import { projectMetrics, relativeEdited, type GalleryProject } from './project-card.data';
import { useGalleryFeedback } from './GalleryProvider';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';
import { ProjectCardDialog, ProjectCardMenu, projectMenuItemMotion } from './ProjectCardOverlays';

export type ProjectCardUpdate = { published?: boolean; starred?: boolean; star_count?: number };
export type ProjectCardProps = {
  project: GalleryProject; onOpen?: () => void; href?: string; readOnly?: boolean;
  onRename?: (name: string) => void; onArchive?: () => void; onDelete?: () => void | Promise<void>;
  onUpdate?: (patch: ProjectCardUpdate) => void;
  onEditLayout?: () => void; onViewRenders?: () => void; onApproveSelection?: () => void; onAddTask?: () => void;
};

export function ProjectCard({ project, onOpen, href, readOnly = false, onRename, onArchive, onDelete, onUpdate }: ProjectCardProps) {
  const reduced = useReducedMotion();
  const { notify, preview } = useGalleryFeedback();
  const [published, setPublished] = useState(!!project.published);
  const [starred, setStarred] = useState(!!project.starred);
  const [count, setCount] = useState(project.star_count ?? 0);
  const [starBusy, setStarBusy] = useState(false);
  const starLock = useRef(false);
  const starAnimation = useAnimationControls();
  const animationMounted = useRef(false);
  useEffect(() => { animationMounted.current = true; return () => { animationMounted.current = false; starAnimation.stop(); }; }, [starAnimation]);
  const [publishBusy, setPublishBusy] = useState(false);
  const publishQueue = useRef(Promise.resolve());
  const publishVersion = useRef(0);
  const confirmedPublication = useRef(!!project.published);
  const [toolbarIndex, setToolbarIndex] = useState(0);
  const toolbar = useRef<HTMLDivElement>(null);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const [popup, setPopup] = useState<'menu' | 'details' | 'delete' | null>(null);
  const menuOpen = popup === 'menu';
  const [shareOpen, setShareOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name || 'Untitled');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deleteLock = useRef(false);
  const deleted = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const receiveImage = useCallback((image: HTMLImageElement | null) => {
    // A cached SSR image may finish before React attaches its load handler.
    if (image?.complete && image.naturalWidth > 0) setLoaded(true);
  }, []);
  const [imageFailed, setImageFailed] = useState(false);
  const [edited, setEdited] = useState('');
  const more = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const menuItemTransition = { type: 'tween' as const, duration: reduced ? 0 : timing.micro };
  const draft = isWorkspaceDraft(project);
  const thumbnail = draft ? null : projectPreviewUrl(project, { public: readOnly });
  const metrics = useMemo(() => projectMetrics(project), [project]);
  const failed = project.status === 'failed' || project.status === 'error';
  const status = failed ? 'Error' : published ? 'Published' : draft ? 'Draft' : 'Uploaded';

  const [previousPublication, setPreviousPublication] = useState(project.published);
  const [previousStars, setPreviousStars] = useState({ starred: project.starred, count: project.star_count });
  const [previousThumbnail, setPreviousThumbnail] = useState(thumbnail);
  // Reconcile refreshed server data before paint, without cascading effect renders.
  if (previousPublication !== project.published) { setPreviousPublication(project.published); setPublished(!!project.published); }
  if (previousStars.starred !== project.starred || previousStars.count !== project.star_count) {
    setPreviousStars({ starred: project.starred, count: project.star_count }); setStarred(!!project.starred); setCount(project.star_count ?? 0);
  }
  if (previousThumbnail !== thumbnail) { setPreviousThumbnail(thumbnail); setLoaded(false); setImageFailed(false); }
  useEffect(() => {
    const update = () => setEdited(relativeEdited(project.updated_at ?? project.created_at));
    update(); const timer = setInterval(update, 60_000); return () => clearInterval(timer);
  }, [project.updated_at, project.created_at]);
  useEffect(() => { if (editing) { input.current?.focus(); input.current?.select(); } }, [editing]);
  useEffect(() => {
    if (!menuOpen) return;
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node) && !more.current?.contains(event.target as Node)) setPopup(null);
    }
    function focusOutside(event: FocusEvent) {
      if (!menu.current?.contains(event.target as Node) && !more.current?.contains(event.target as Node)) setPopup(null);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', focusOutside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', focusOutside); };
  }, [menuOpen]);

  function closeMenu(restore = true) { setPopup(null); if (restore) more.current?.focus(); }
  async function deleteProject() {
    if (!onDelete || deleteLock.current) return;
    deleteLock.current = true; setDeleteBusy(true); setDeleteError('');
    try {
      await onDelete();
      deleted.current = true;
      setPopup(null);
      notify({ message: `Deleted: ${project.name || 'Untitled'}` });
    } catch {
      setDeleteError('Could not delete this project. Your project is still available. Please try again.');
    } finally { deleteLock.current = false; setDeleteBusy(false); }
  }
  function changePublication(next: boolean, undo = false) {
    if (!undo && !publishBusy) confirmedPublication.current = published;
    const version = ++publishVersion.current;
    setPublishBusy(true); setPublished(next); onUpdate?.({ published: next });
    if (!undo) notify(next ? { message: `Published: ${project.name || 'Untitled'}` } : { message: `Unpublished: ${project.name || 'Untitled'}`, undo: () => changePublication(true, true) });
    // Undo is serialized after the original DELETE, even on a slow connection.
    publishQueue.current = publishQueue.current.then(async () => {
      try {
        const response = await fetch(`/api/projects/${project.id}/publish`, { method: next ? 'POST' : 'DELETE' });
        if (!response.ok) throw new Error();
        confirmedPublication.current = next;
      } catch {
        if (version === publishVersion.current) {
          setPublished(confirmedPublication.current); onUpdate?.({ published: confirmedPublication.current });
          notify({ message: 'Could not change publication. Previous status restored.', error: true });
        }
      } finally { if (version === publishVersion.current) setPublishBusy(false); }
    });
  }
  async function toggleStar() {
    if (starLock.current) return;
    starLock.current = true; setStarBusy(true);
    const next = !starred, previous = count, nextCount = Math.max(0, count + (next ? 1 : -1));
    setStarred(next); setCount(nextCount);
    if (!reduced) void starAnimation.start({ scale: timing.starScale, transition: timing.spring }).then(() => { if (animationMounted.current) return starAnimation.start({ scale: 1, transition: timing.spring }); });
    try {
      const response = await fetch(`/api/projects/${project.id}/star`, { method: next ? 'POST' : 'DELETE' });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to star projects.' : 'Could not update star. Try again.');
      onUpdate?.({ starred: next, star_count: nextCount });
    } catch (cause) { setStarred(!next); setCount(previous); notify({ message: cause instanceof Error ? cause.message : 'Could not update star.', error: true }); }
    finally { starLock.current = false; setStarBusy(false); }
  }
  function saveName() { if (name.trim()) onRename?.(name.trim()); setEditing(false); more.current?.focus(); }
  const starLabel = `${starred ? 'Unfavorite' : 'Favorite'} ${project.name || 'project'}${count > 0 ? ` (${count} stars)` : ''}`;
  const floorCount = project.floor_count ?? project.floorplan_editor_state?.projectFloorPlan?.floors.length ?? (project.floorplan_editor_state?.floorPlanState ? 1 : undefined);
  const details = `${status} · ${metrics} · ${floorCount == null ? 'Floors not measured' : `${floorCount} ${floorCount === 1 ? 'floor' : 'floors'}`} · ${edited || 'Edit date unavailable'}`;
  const tileProps = (index: number) => ({ index, tabIndex: toolbarIndex === index ? 0 : -1, onFocus: () => setToolbarIndex(index) });

  async function shareProject() {
    if (!readOnly) { setShareOpen(true); return; }
    try {
      await navigator.clipboard.writeText(new URL(href ?? `/community/${project.id}`, window.location.origin).href);
      notify({ message: `Shared link copied: ${project.name || 'Untitled'}` });
    } catch { notify({ message: 'Could not copy the link. Try again.', error: true }); }
  }

  return <motion.article className={styles.card} data-project-card={project.id}
    onHoverStart={() => setHovered(true)} onHoverEnd={() => setHovered(false)} whileHover={reduced ? undefined : { y: timing.lift }} transition={timing.spring}>
    <span className={styles.hoverBadge} aria-hidden="true"><ArrowUpRight /></span>
    <div className={styles.media}>
      {(!thumbnail || imageFailed) && <div className={styles.placeholder} aria-label={imageFailed ? 'Preview unavailable' : 'No layout saved yet'}><LayoutTemplate aria-hidden="true" /></div>}
      {thumbnail && !loaded && !imageFailed && <div className={`${styles.placeholder} ${styles.skeleton}`} aria-hidden="true" />}
      {thumbnail && !imageFailed && <motion.img ref={receiveImage} key={thumbnail} className={styles.thumbnailImage}
        layoutId={reduced ? undefined : `project-thumbnail-${project.id}`} src={thumbnail} alt="" loading="lazy"
        initial={{ opacity: 0 }} animate={{ opacity: loaded ? 1 : 0, scale: hovered && !reduced ? timing.zoom : 1 }}
        transition={{ duration: timing.standard, ease: timing.entrance }} onLoad={() => setLoaded(true)} onError={() => setImageFailed(true)} />}

    </div>

    <div className={styles.titleRow}>
      {editing ? <div className={styles.rename}>
        <input ref={input} className={styles.input} aria-label="Project name" maxLength={200} value={name}
          onChange={event => setName(event.target.value)} onKeyDown={event => {
            if (event.key === 'Enter') saveName();
            if (event.key === 'Escape') { setEditing(false); more.current?.focus(); }
          }} />
        <button type="button" className={styles.button} title="Save name" aria-label="Save name" onClick={saveName}><Check aria-hidden="true" /></button>
        <button type="button" className={styles.button} title="Cancel rename" aria-label="Cancel rename" onClick={() => { setEditing(false); more.current?.focus(); }}><X aria-hidden="true" /></button>
      </div> : <h3 className={styles.title}>{project.name || 'Untitled'}</h3>}
    </div>
    {!editing && <Link href={href ?? `/projects/${project.id}`} prefetch={false} className={styles.open}
        aria-label={`Open ${project.name || 'Untitled'}`} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          if (thumbnail && loaded && !imageFailed) preview(project.id, thumbnail);
          if (onOpen) { event.preventDefault(); onOpen(); }
        }} />}

    <div className={styles.more} data-open={menuOpen}>
      <ProjectActionTile ref={more} label="More actions" popup="menu" expanded={menuOpen} controls={menuOpen ? menuId : undefined}
        onClick={() => setPopup(value => value === 'menu' ? null : 'menu')}><MoreHorizontal aria-hidden="true" /></ProjectActionTile>
    </div>

    {!editing && <div ref={toolbar} role="toolbar" aria-label={`Actions for ${project.name || 'project'}`} className={styles.toolbar} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
      const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + step + buttons.length) % buttons.length;
      setToolbarIndex(next); buttons[next]?.focus();
    }}>
      <ProjectActionTile {...tileProps(0)} label={starLabel} active={starred} unavailable={starBusy} onClick={() => void toggleStar()}>
        <motion.span animate={starAnimation} initial={{ scale: 1 }} className={styles.starIcon}><Star aria-hidden="true" /><Star aria-hidden="true" className={styles.starFill} fill="currentColor" style={{ opacity: starred ? 1 : 0 }} /></motion.span>
      </ProjectActionTile>
      <ProjectActionTile {...tileProps(1)} ref={shareTrigger} label={readOnly ? 'Share project' : 'Share or export'} onClick={() => void shareProject()}><Share2 aria-hidden="true" /></ProjectActionTile>
      <ProjectActionTile {...tileProps(2)} label={readOnly ? 'Public · Only the owner can change visibility' : publishBusy ? 'Updating visibility' : published ? 'Public · Make private' : 'Private · Publish to Community'}
        unavailable={readOnly || publishBusy} onClick={() => changePublication(!published)}>
        {published || readOnly ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
      </ProjectActionTile>
    </div>}

    <AnimatePresence mode="wait" initial={false}>
      {popup === 'menu' && <ProjectCardMenu key="menu" id={menuId} menuRef={menu} onClose={closeMenu}>
        <motion.button variants={projectMenuItemMotion} transition={menuItemTransition} type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => setPopup('details')}><Info aria-hidden="true" />Details</motion.button>
        {onRename && <motion.button variants={projectMenuItemMotion} transition={menuItemTransition} type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(false); setName(project.name || 'Untitled'); setEditing(true); }}><Pencil aria-hidden="true" />Rename</motion.button>}
        {onArchive && <motion.button variants={projectMenuItemMotion} transition={menuItemTransition} type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(); onArchive(); }}><Archive aria-hidden="true" />Archive</motion.button>}
        {onDelete && <motion.button variants={projectMenuItemMotion} transition={menuItemTransition} type="button" role="menuitem" className={styles.button} data-variant="destructive-ghost" onClick={() => { setDeleteError(''); setPopup('delete'); }}><Trash2 aria-hidden="true" />Delete</motion.button>}
      </ProjectCardMenu>}
      {(popup === 'details' || popup === 'delete') && <ProjectCardDialog key={popup} kind={popup} name={project.name || 'Untitled'} details={details} author={project.author_name}
        busy={deleteBusy} error={popup === 'delete' ? deleteError : ''} onClose={() => { if (!deleteLock.current) setPopup(null); }} onDelete={() => void deleteProject()}
        onAfterClose={() => {
          const remaining = deleted.current ? Array.from(document.querySelectorAll<HTMLButtonElement>('[data-project-card] button[aria-label="More actions"]'))
            .find(button => button.closest('[data-project-card]')?.getAttribute('data-project-card') !== project.id) : null;
          (remaining ?? more.current ?? document.querySelector<HTMLElement>('[aria-label="Recent projects"]'))?.focus();
        }} />}
    </AnimatePresence>
    {shareOpen && <ShareDialog projectId={project.id} onClose={() => { setShareOpen(false); shareTrigger.current?.focus(); }} anchorEl={shareTrigger.current} />}
  </motion.article>;
}

export function ProjectCardSkeleton() {
  return <article className={styles.card} aria-hidden="true"><div className={styles.skeleton} /></article>;
}
