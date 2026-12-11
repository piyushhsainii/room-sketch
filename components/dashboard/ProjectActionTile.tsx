'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { forwardRef, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

type Props = {
  label: string; children: ReactNode; onClick: () => void; active?: boolean; unavailable?: boolean;
  destructive?: boolean; count?: number; index: number; tabIndex: number; onFocus: () => void;
  expanded?: boolean; controls?: string; popup?: 'menu' | 'dialog';
};

/** Shared tile behavior: delayed hover/focus tooltip and touch long-press. */
export const ProjectActionTile = forwardRef<HTMLButtonElement, Props>(function ProjectActionTile(
  { label, children, onClick, active, unavailable, destructive, count, index, tabIndex, onFocus, expanded, controls, popup }, ref,
) {
  const [tip, setTip] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const longPressed = useRef(false);
  const touch = useRef(false);
  const reduced = useReducedMotion();
  const id = useId();
  function hide() { clearTimeout(timer.current); setTip(false); }
  function schedule() { clearTimeout(timer.current); timer.current = setTimeout(() => setTip(true), timing.tooltipDelayMs); }
  useEffect(() => () => clearTimeout(timer.current), []);
  return <span className={styles.tileWrap} data-align={index === 0 ? 'start' : index === 4 ? 'end' : 'center'}>
    <motion.button ref={ref} type="button" className={styles.tile} aria-label={label} aria-describedby={tip ? id : undefined}
      aria-pressed={active} aria-disabled={unavailable || undefined} aria-haspopup={popup} aria-expanded={expanded} aria-controls={controls}
      data-active={active || undefined} data-destructive={destructive || undefined} tabIndex={tabIndex}
      onFocus={() => { onFocus(); if (!touch.current) schedule(); }} onBlur={() => { touch.current = false; hide(); }} onPointerEnter={event => { if (event.pointerType !== 'touch') schedule(); }}
      onPointerLeave={hide} onPointerCancel={hide} onContextMenu={event => { if (longPressed.current) event.preventDefault(); }}
      onPointerDown={event => {
        longPressed.current = false;
        touch.current = event.pointerType === 'touch';
        if (event.pointerType !== 'touch') return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { longPressed.current = true; setTip(true); }, timing.tooltipDelayMs);
      }}
      onPointerUp={event => {
        if (event.pointerType !== 'touch') return;
        clearTimeout(timer.current);
        if (longPressed.current) timer.current = setTimeout(() => setTip(false), timing.touchTooltipMs);
      }}
      onClick={() => { if (longPressed.current) { longPressed.current = false; return; } hide(); if (!unavailable) onClick(); }}
      whileHover={reduced || unavailable ? undefined : { y: timing.tileLift }}
      whileTap={reduced || unavailable ? undefined : { scale: timing.tilePress }} transition={timing.spring}>
      {children}
      {active && <span className={styles.activeDot} aria-hidden="true" />}
      {count != null && count > 0 && <span className={styles.countBadge} aria-hidden="true"><AnimatePresence mode="wait" initial={false}>
        <motion.span key={count} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.tooltip }}>{Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(count)}</motion.span>
      </AnimatePresence></span>}
    </motion.button>
    <AnimatePresence>{tip && <motion.span id={id} role="tooltip" className={styles.tileTooltip} initial={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} transition={{ duration: timing.tooltip }}>{label}</motion.span>}</AnimatePresence>
  </span>;
});
