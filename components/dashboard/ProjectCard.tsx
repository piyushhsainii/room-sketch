'use client';

import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Archive, Check, CircleAlert, EyeOff, FileClock, Globe, LayoutTemplate, MoreHorizontal, Info, Pencil, Share2, Sparkles, Star, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ShareDialog } from '../ui/ExportShareable';
import { isWorkspaceDraft, projectPreviewUrl } from '@/lib/workspace/project-preview';
import { ArchitectAgentMenu } from '@/components/live-agent/ArchitectAgentMenu';
import { ProjectActionTile } from './ProjectActionTile';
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
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [toolbarIndex, setToolbarIndex] = useState(0);
  const toolbar = useRef<HTMLDivElement>(null);
  const shareTrigger = useRef<HTMLButtonElement>(null);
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
  const draft = isWorkspaceDraft(project);
  const thumbnail = draft ? null : projectPreviewUrl(project, { public: readOnly });
  const metrics = useMemo(() => projectMetrics(project), [project]);
  const failed = project.status === 'failed' || project.status === 'error';
  const status = failed ? 'Error' : published ? 'Live' : draft ? 'Draft' : 'Uploaded';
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
  const details = `${metrics} · ${floorCount == null ? 'Floors not measured' : `${floorCount} ${floorCount === 1 ? 'floor' : 'floors'}`} · ${edited || 'Edit date unavailable'}`;
  const tileProps = (index: number) => ({ index, tabIndex: toolbarIndex === index ? 0 : -1, onFocus: () => setToolbarIndex(index) });
  const inactiveSparkles = <span className={styles.aiGlyph}><Sparkles aria-hidden="true" /><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 3 18 18" /></svg></span>;

  async function shareProject() {
    if (!readOnly) { setShareOpen(true); return; }
    try {
      await navigator.clipboard.writeText(new URL(href ?? `/community/${project.id}`, window.location.origin).href);
      notify({ message: `Shared link copied: ${project.name || 'Untitled'}` });
    } catch { notify({ message: 'Could not copy the link. Try again.', error: true }); }
  }

  return <motion.article className={styles.card} data-ai-open={assistantOpen} data-project-card={project.id}
    onHoverStart={() => setHovered(true)} onHoverEnd={() => setHovered(false)} whileHover={reduced ? undefined : { y: timing.lift }} transition={timing.spring}>
    <span className={styles.ambient} aria-hidden="true"><span className={styles.grain} /></span>
    <div className={styles.media}>
      {(!thumbnail || imageFailed) && <div className={styles.placeholder} aria-label={imageFailed ? 'Preview unavailable' : 'No layout saved yet'}><LayoutTemplate aria-hidden="true" /></div>}
      {thumbnail && !loaded && !imageFailed && <div className={`${styles.placeholder} ${styles.skeleton}`} aria-hidden="true" />}
      {thumbnail && !imageFailed && <motion.img ref={receiveImage} key={thumbnail} className={styles.thumbnailImage}
        layoutId={reduced ? undefined : `project-thumbnail-${project.id}`} src={thumbnail} alt="" loading="lazy"
        initial={{ opacity: 0 }} animate={{ opacity: loaded ? 1 : 0, scale: hovered && !reduced ? timing.zoom : 1 }}
        transition={{ duration: timing.standard, ease: timing.entrance }} onLoad={() => setLoaded(true)} onError={() => setImageFailed(true)} />}
      <AnimatePresence mode="wait" initial={false}><motion.span key={status} className={styles.overlayChip}
        data-tone={failed ? 'danger' : published ? 'success' : 'neutral'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: timing.micro }}><StatusIcon aria-hidden="true" />{status}</motion.span></AnimatePresence>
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
      </div> : <h3 className={styles.title} title={`${project.name || 'Untitled'} — ${details}`}>{project.name || 'Untitled'}</h3>}
      <Link href={href ?? `/projects/${project.id}`} prefetch={false} className={`${styles.button} ${styles.open}`} data-variant="primary"
        aria-label="Open project" title={`${project.name || 'Untitled'} — ${details}`} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          if (thumbnail && loaded && !imageFailed) preview(project.id, thumbnail);
          if (onOpen) { event.preventDefault(); onOpen(); }
        }}><ArrowUpRight aria-hidden="true" /></Link>
    </div>

    <div ref={toolbar} role="toolbar" aria-label={`Actions for ${project.name || 'project'}`} className={styles.toolbar} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
      const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + step + buttons.length) % buttons.length;
      setToolbarIndex(next); buttons[next]?.focus();
    }}>
      <ProjectActionTile {...tileProps(0)} label={starLabel} active={starred} unavailable={starBusy} count={count} onClick={() => void toggleStar()}>
        <motion.span animate={starAnimation} initial={{ scale: 1 }} className={styles.starIcon}><Star aria-hidden="true" /><Star aria-hidden="true" className={styles.starFill} fill="currentColor" style={{ opacity: starred ? 1 : 0 }} /></motion.span>
      </ProjectActionTile>
      {readOnly ? <ProjectActionTile {...tileProps(1)} label="AI assistant (owner only)" active={false} unavailable onClick={() => {}}>{inactiveSparkles}</ProjectActionTile> :
        <ArchitectAgentMenu projectId={project.id} onOpenChange={setAssistantOpen} renderTrigger={({ buttonRef, onClick, expanded, controls }) =>
          <ProjectActionTile {...tileProps(1)} ref={buttonRef} label={expanded ? 'Close AI assistant' : 'Open AI assistant'} active={expanded}
            expanded={expanded} controls={controls} popup="dialog" onClick={onClick}>
            <AnimatePresence mode="wait" initial={false}><motion.span key={String(expanded)} className={styles.aiGlyph} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.tooltip }}>
              {expanded ? <Sparkles aria-hidden="true" /> : inactiveSparkles}
            </motion.span></AnimatePresence>
            {expanded && <motion.span className={styles.sparklePulse} aria-hidden="true" initial={{ opacity: 1, scale: timing.exitScale }} animate={{ opacity: 0, scale: timing.starScale }} transition={{ duration: reduced ? 0 : timing.sparkle }} />}
          </ProjectActionTile>} />}
      <ProjectActionTile {...tileProps(2)} ref={shareTrigger} label={readOnly ? 'Share project' : 'Share or export'} onClick={() => void shareProject()}><Share2 aria-hidden="true" /></ProjectActionTile>
      <ProjectActionTile {...tileProps(3)} label={readOnly ? 'Unpublish (owner only)' : publishBusy ? 'Updating publication' : published ? 'Unpublish' : 'Publish'}
        destructive={published} unavailable={readOnly || publishBusy} onClick={() => changePublication(!published)}>{published || readOnly ? <EyeOff aria-hidden="true" /> : <Globe aria-hidden="true" />}</ProjectActionTile>
      <ProjectActionTile {...tileProps(4)} ref={more} label="More actions" popup="menu" expanded={menuOpen} controls={menuOpen ? menuId : undefined} onClick={() => setMenuOpen(value => !value)}><MoreHorizontal aria-hidden="true" /></ProjectActionTile>
    </div>

    <AnimatePresence>{menuOpen && <motion.div ref={menu} id={menuId} role="menu" aria-label="Project actions" className={styles.menu}
      initial={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }}
      transition={{ duration: timing.tooltip }} onKeyDown={event => {
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'Escape') { event.preventDefault(); closeMenu(); }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault(); items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }
        if (event.key === 'Tab') setMenuOpen(false);
      }}>
      <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(false); setDetailsOpen(true); }}><Info aria-hidden="true" />Details</button>
      {onRename && <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(false); setName(project.name || 'Untitled'); setEditing(true); }}><Pencil aria-hidden="true" />Rename</button>}
      {onArchive && <button type="button" role="menuitem" className={styles.button} data-variant="ghost" onClick={() => { closeMenu(); onArchive(); }}><Archive aria-hidden="true" />Archive</button>}
      {onDelete && <button type="button" role="menuitem" className={styles.button} data-variant="destructive-ghost" onClick={() => { closeMenu(false); setConfirmDelete(true); }}><Trash2 aria-hidden="true" />Delete</button>}
    </motion.div>}</AnimatePresence>
    {detailsOpen && <div className={styles.menu} role="dialog" aria-label="Project details" onKeyDown={event => { if (event.key === 'Escape') { setDetailsOpen(false); more.current?.focus(); } }}>
      <p>{details}</p>{project.author_name && <p>By {project.author_name}</p>}
      <button autoFocus type="button" className={styles.button} onClick={() => { setDetailsOpen(false); more.current?.focus(); }}>Close details</button>
    </div>}
    {confirmDelete && <div className={styles.menu} role="alertdialog" aria-label="Delete project?" aria-describedby={`${menuId}-delete`} onKeyDown={event => { if (event.key === 'Escape') { setConfirmDelete(false); more.current?.focus(); } }}>
      <p id={`${menuId}-delete`}>Delete “{project.name || 'Untitled'}”? This cannot be undone.</p>
      <button autoFocus type="button" className={styles.button} onClick={() => { setConfirmDelete(false); more.current?.focus(); }}>Cancel</button>
      <button type="button" className={styles.button} data-variant="destructive-ghost" onClick={() => { setConfirmDelete(false); onDelete?.(); }}><Trash2 aria-hidden="true" />Delete</button>
    </div>}
    {shareOpen && <ShareDialog projectId={project.id} onClose={() => { setShareOpen(false); shareTrigger.current?.focus(); }} anchorEl={shareTrigger.current} />}
  </motion.article>;
}

export function ProjectCardSkeleton() {
  return <article className={styles.card} aria-hidden="true"><div className={`${styles.media} ${styles.skeleton}`} />
    <div className={styles.titleRow}><div className={`${styles.skeleton} ${styles.skeletonTitle}`} /><div className={`${styles.skeleton} ${styles.skeletonOpen}`} /></div>
    <div className={styles.toolbar}>{Array.from({ length: 5 }, (_, index) => <span key={index} className={`${styles.tile} ${styles.skeleton}`} />)}</div>
  </article>;
}
