'use client';

import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Archive, Check, CircleAlert, EyeOff, FileClock, Globe, LayoutTemplate, MoreHorizontal, Pencil, Share2, Sparkles, SparklesIcon, Star, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ShareDialog } from '../ui/ExportShareable';
import { isWorkspaceDraft, projectPreviewUrl } from '@/lib/workspace/project-preview';
import { useAgentActivity } from '@/lib/live-agent/client';
import { liveAgentClientEnabled, phaseLabel } from '@/lib/live-agent/types';
import { projectMetrics, relativeEdited, type GalleryProject } from './project-card.data';
import { useGalleryFeedback } from './GalleryProvider';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

export type ProjectCardUpdate = { published?: boolean; starred?: boolean; star_count?: number };
export type ProjectCardProps = {
  project: GalleryProject; onOpen?: () => void; href?: string; readOnly?: boolean;
  onRename?: (name: string) => void; onArchive?: () => void; onDelete?: () => void;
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
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name || 'Untitled');
  const [confirmDelete, setConfirmDelete] = useState(false);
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
  const { runs } = useAgentActivity();
  const run = liveAgentClientEnabled ? runs.find(item => item.project_id === project.id) : undefined;
  const active = !!run && ['preparing', 'building', 'validating', 'saving', 'preview_ready'].includes(run.phase);
  const aiError = !!run && ['needs_attention', 'conflict'].includes(run.phase);
  const aiLabel = aiError ? `AI · ${phaseLabel(run!.phase)}` : active ? `AI Active · ${phaseLabel(run!.phase)}` : 'AI Inactive';
  const draft = isWorkspaceDraft(project);
  const thumbnail = draft ? null : readOnly ? project.thumbnail_url || `/api/projects/${project.id}/snapshot?public=1` : projectPreviewUrl(project);
  const metrics = useMemo(() => projectMetrics(project), [project]);
  const failed = project.status === 'failed' || project.status === 'error';
  const status = failed ? 'Error' : published ? 'Published' : draft ? 'Draft' : 'Uploaded';
  const StatusIcon = failed ? CircleAlert : published ? Globe : FileClock;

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
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node) && !more.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menuOpen]);

  function closeMenu(restore = true) { setMenuOpen(false); if (restore) more.current?.focus(); }
  function changePublication(next: boolean, undo = false) {
    if (!undo && !publishBusy) confirmedPublication.current = published;
    const version = ++publishVersion.current;
    setPublishBusy(true); setPublished(next); setError(''); onUpdate?.({ published: next });
    if (!undo) notify(next ? { message: 'Published to Community.' } : { message: 'Unpublished.', undo: () => changePublication(true, true) });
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
    starLock.current = true; setStarBusy(true); setError('');
    const next = !starred, previous = count, nextCount = Math.max(0, count + (next ? 1 : -1));
    setStarred(next); setCount(nextCount);
    if (!reduced) void starAnimation.start({ scale: timing.starScale, transition: timing.spring }).then(() => { if (animationMounted.current) return starAnimation.start({ scale: 1, transition: timing.spring }); });
    try {
      const response = await fetch(`/api/projects/${project.id}/star`, { method: next ? 'POST' : 'DELETE' });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to star projects.' : 'Could not update star. Try again.');
      onUpdate?.({ starred: next, star_count: nextCount });
    } catch (cause) { setStarred(!next); setCount(previous); setError(cause instanceof Error ? cause.message : 'Could not update star.'); }
    finally { starLock.current = false; setStarBusy(false); }
  }
  function saveName() { if (name.trim()) onRename?.(name.trim()); setEditing(false); more.current?.focus(); }
  const starLabel = `${starred ? 'Unstar' : 'Star'} ${project.name || 'project'}`;
  return <motion.article className={styles.card} data-project-card={project.id} onHoverStart={() => setHovered(true)} onHoverEnd={() => setHovered(false)} whileHover={reduced ? undefined : { y: timing.lift }} whileTap={reduced ? undefined : { scale: timing.press }} transition={timing.spring}>
    <div className={styles.media}>
      {(!thumbnail || imageFailed) && <div className={styles.placeholder}><LayoutTemplate aria-hidden="true" /><span>{imageFailed ? 'Preview unavailable' : 'No layout saved yet'}</span></div>}
      {thumbnail && !loaded && !imageFailed && <div className={`${styles.placeholder} ${styles.skeleton}`} aria-hidden="true" />}
      {thumbnail && !imageFailed && <motion.img ref={receiveImage} key={thumbnail} className={styles.thumbnailImage} layoutId={reduced ? undefined : `project-thumbnail-${project.id}`} src={thumbnail} alt="" loading="lazy" initial={{ opacity: 0 }} animate={{ opacity: loaded ? 1 : 0, scale: hovered && !reduced ? timing.zoom : 1 }} transition={{ duration: timing.standard, ease: timing.entrance }} onLoad={() => setLoaded(true)} onError={event => {
        const fallback = `/api/projects/${project.id}/snapshot?${readOnly ? 'public=1&' : ''}v=${encodeURIComponent(project.updated_at ?? '')}`;
        if (event.currentTarget.dataset.fallback) setImageFailed(true);
        else { event.currentTarget.dataset.fallback = 'true'; event.currentTarget.src = fallback; }
      }} />}
      <AnimatePresence mode="wait" initial={false}><motion.span key={status} className={styles.overlayChip} data-tone={failed ? "danger" : published ? "success" : "neutral"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.micro }}><StatusIcon aria-hidden="true" />{status}</motion.span></AnimatePresence>
    </div>
    <div className={styles.content}>
      {editing ? <div className={styles.rename}>
        <input ref={input} className={styles.input} aria-label="Project name" maxLength={200} value={name} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') saveName(); if (event.key === 'Escape') { setEditing(false); more.current?.focus(); } }} />
        <button type="button" className={styles.button} title="Save name" aria-label="Save name" onClick={saveName}><Check aria-hidden="true" /></button>
        <button type="button" className={styles.button} title="Cancel rename" aria-label="Cancel rename" onClick={() => { setEditing(false); more.current?.focus(); }}><X aria-hidden="true" /></button>
      </div> : <h3 className={styles.title} title={project.name || 'Untitled'}>{project.name || 'Untitled'}</h3>}
      <p className={styles.metadata} title={`${metrics} · ${edited}`}>{metrics}</p>
      <p className={styles.metadata}>{edited || 'Edit date unavailable'}{project.author_name ? ` · ${project.author_name}` : ''}</p>
      <div className={styles.metaRow} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}><motion.span layout={!reduced} key={aiLabel} className={styles.chip} data-tone={aiError ? 'danger' : active ? 'active' : 'neutral'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.micro }}>
          {aiError ? <CircleAlert aria-hidden="true" /> : active ? <Sparkles aria-hidden="true" /> : <span aria-hidden="true" style={{ position: 'relative', display: 'inline-flex' }}><SparklesIcon /><svg viewBox="0 0 24 24" style={{ position: 'absolute', inset: 0 }}><path d="m3 3 18 18" fill="none" stroke="currentColor" /></svg></span>}{aiLabel}
        </motion.span></AnimatePresence>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.footer}>
        <Link href={href ?? `/projects/${project.id}`} prefetch={false} className={`${styles.button} ${styles.open}`} data-variant="primary" aria-label={`Open ${project.name || 'project'}`} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          if (thumbnail && loaded && !imageFailed) preview(project.id, thumbnail);
          if (onOpen) { event.preventDefault(); onOpen(); }
        }}>Open <ArrowUpRight aria-hidden="true" /></Link>
        <span className={styles.action}>
          <button type="button" className={styles.button} aria-label={starLabel} title={starLabel} aria-pressed={starred} disabled={starBusy} onClick={() => void toggleStar()}>
            <motion.span animate={starAnimation} initial={{ scale: 1 }} className={styles.starIcon}><Star aria-hidden="true" /><Star aria-hidden="true" className={styles.starFill} fill="currentColor" style={{ opacity: starred ? 1 : 0 }} /></motion.span>
            <AnimatePresence mode="popLayout" initial={false}>{count > 0 && <motion.span key={count} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.micro }}>{count}</motion.span>}</AnimatePresence>
          </button><span className={styles.tooltip} aria-hidden="true">{starred ? 'Unstar' : 'Star'}</span>
        </span>
        {!readOnly && <span className={styles.action}>
          <button ref={more} type="button" className={styles.button} aria-label={`More actions for ${project.name || 'project'}`} title="More actions" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined} onClick={() => setMenuOpen(value => !value)} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setMenuOpen(true); } }}><MoreHorizontal aria-hidden="true" /></button><span className={styles.tooltip} aria-hidden="true">More actions</span>
        </span>}
      </div>
    </div>
    <AnimatePresence>{menuOpen && <motion.div ref={menu} id={menuId} role="menu" aria-label="Project actions" className={styles.menu} initial={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} transition={{ duration: timing.micro }} onKeyDown={event => {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Escape') { event.preventDefault(); closeMenu(); }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
      if (event.key === 'Tab') setMenuOpen(false);
    }}>
      <button type="button" role="menuitem" className={styles.button} data-variant={published ? 'destructive-ghost' : 'ghost'} disabled={publishBusy} onClick={() => { closeMenu(); changePublication(!published); }}>{published ? <EyeOff aria-hidden="true" /> : <Globe aria-hidden="true" />}{publishBusy ? 'Updating…' : published ? 'Unpublish' : 'Publish to Community'}</button>
      <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(); setShareOpen(true); }}><Share2 aria-hidden="true" />Export / Share</button>
      {onRename && <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(false); setName(project.name || 'Untitled'); setEditing(true); }}><Pencil aria-hidden="true" />Rename</button>}
      {onArchive && <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(); onArchive(); }}><Archive aria-hidden="true" />Archive</button>}
      {onDelete && <button type="button" role="menuitem" className={styles.button} data-variant="destructive-ghost" onClick={() => { closeMenu(false); setConfirmDelete(true); }}><Trash2 aria-hidden="true" />Delete…</button>}
    </motion.div>}</AnimatePresence>
    {confirmDelete && <div className={styles.menu} role="alertdialog" aria-label="Delete project?" aria-describedby={`${menuId}-delete`} onKeyDown={event => { if (event.key === 'Escape') { setConfirmDelete(false); more.current?.focus(); } }}>
      <p id={`${menuId}-delete`}>Delete “{project.name || 'Untitled'}”? This cannot be undone.</p>
      <button autoFocus type="button" className={styles.button} onClick={() => { setConfirmDelete(false); more.current?.focus(); }}>Cancel</button>
      <button type="button" className={styles.button} data-variant="destructive-ghost" onClick={() => { setConfirmDelete(false); onDelete?.(); }}><Trash2 aria-hidden="true" />Delete</button>
    </div>}
    {shareOpen && <ShareDialog projectId={project.id} onClose={() => { setShareOpen(false); more.current?.focus(); }} anchorEl={more.current} />}
  </motion.article>;
}

export function ProjectCardSkeleton() {
  return <article className={styles.card} aria-hidden="true"><div className={`${styles.media} ${styles.skeleton}`} /><div className={styles.content}>
    <div className={`${styles.skeleton} ${styles.skeletonTitle}`} /><div className={`${styles.skeleton} ${styles.skeletonMetadata}`} /><div className={`${styles.skeleton} ${styles.skeletonMetadata}`} /><div className={`${styles.skeleton} ${styles.skeletonChip}`} /><div className={`${styles.skeleton} ${styles.skeletonFooter}`} />
  </div></article>;
}
