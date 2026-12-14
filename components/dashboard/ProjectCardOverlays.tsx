'use client';

import { motion, useIsPresent, useReducedMotion } from 'motion/react';
import { Info, LoaderCircle, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

export const projectMenuItemMotion = {
  hidden: { opacity: 0, y: 3 },
  visible: { opacity: 1, y: 0 },
};

export function ProjectCardMenu({ id, menuRef, children, onClose }: {
  id: string; menuRef: RefObject<HTMLDivElement | null>; children: ReactNode; onClose: (restore?: boolean) => void;
}) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  useEffect(() => { menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, [menuRef]);
  return <motion.div ref={menuRef} id={id} role="menu" aria-label="Project actions" aria-hidden={!present || undefined}
    inert={!present} className={styles.menu} initial="hidden" animate="visible" exit="hidden"
    variants={{
      hidden: { opacity: 0, scale: reduced ? 1 : .98, y: reduced ? 0 : -4, transition: { type: 'tween', duration: reduced ? 0 : timing.tooltip } },
      visible: { opacity: 1, scale: 1, y: 0, transition: { type: 'tween', duration: reduced ? 0 : timing.standard, ease: timing.entrance, delayChildren: reduced ? 0 : .04, staggerChildren: reduced ? 0 : .035 } },
    }}
    onKeyDown={event => {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
      if (event.key === 'Tab') onClose(false);
    }}>
    <p className={styles.menuHeading} role="presentation">Project actions</p>
    {children}
  </motion.div>;
}

/** Native modality supplies focus containment and makes the gallery inert. */
export function ProjectCardDialog({ kind, name, details, author, busy, error, onClose, onDelete, onAfterClose }: {
  kind: 'details' | 'delete'; name: string; details: string; author?: string | null;
  busy: boolean; error: string; onClose: () => void; onDelete: () => void; onAfterClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const id = useId();
  const afterClose = useRef(onAfterClose);
  useEffect(() => { afterClose.current = onAfterClose; }, [onAfterClose]);
  const deleting = kind === 'delete';
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    cancel.current?.focus();
    return () => { element.close(); requestAnimationFrame(() => afterClose.current()); };
  }, []);
  return createPortal(<motion.dialog ref={dialog} className={styles.dialog} role={deleting ? 'alertdialog' : 'dialog'}
    aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} aria-busy={busy}
    data-exiting={!present || undefined}
    initial={{ opacity: 0, y: reduced ? 0 : 12, scale: reduced ? 1 : .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: reduced ? 0 : 6, scale: reduced ? 1 : .98 }}
    transition={{ type: 'tween', duration: reduced ? 0 : timing.standard, ease: timing.entrance }}
    onCancel={event => { event.preventDefault(); if (!busy && present) onClose(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}
    onClick={event => {
      // Only a backdrop click, never a click in the panel's padding.
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) && !busy && present) onClose();
    }}>
    <button type="button" className={styles.dialogClose} aria-label="Close dialog" disabled={busy || !present} onClick={onClose}><X aria-hidden="true" /></button>
    <div className={styles.dialogIcon} data-danger={deleting}>{deleting ? <Trash2 aria-hidden="true" /> : <Info aria-hidden="true" />}</div>
    <motion.div initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'tween', duration: reduced ? 0 : timing.standard, delay: reduced ? 0 : .06 }}>
      <h2 id={`${id}-title`}>{deleting ? 'Delete project?' : 'Project details'}</h2>
      <p id={`${id}-description`} className={styles.dialogDescription}>{deleting
        ? <>“<strong>{name}</strong>” will be permanently deleted. This cannot be undone.</>
        : <><strong>{name}</strong><br />{details}{author && <><br />By {author}</>}</>}</p>
    </motion.div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <p role="status" className={busy ? styles.dialogStatus : styles.srOnly}>{busy ? 'Deleting project. Please wait…' : ''}</p>
    <motion.div className={styles.dialogActions} initial={{ opacity: reduced ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ type: 'tween', duration: reduced ? 0 : timing.standard, delay: reduced ? 0 : .1 }}>
      <button ref={cancel} type="button" className={styles.button} disabled={busy || !present} onClick={onClose}>{deleting ? 'Cancel' : 'Done'}</button>
      {deleting && <button type="button" className={styles.button} data-variant="destructive" disabled={busy || !present} onClick={onDelete}>
        {busy ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />}{busy ? 'Deleting…' : 'Delete project'}
      </button>}
    </motion.div>
  </motion.dialog>, document.body);
}
