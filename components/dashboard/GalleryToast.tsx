'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import type { Notice } from './GalleryProvider';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

export default function GalleryToast({ notice, dismiss }: { notice: Notice | null; dismiss: () => void }) {
  const reduced = useReducedMotion();
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pause = useCallback(() => clearTimeout(timeout.current), []);
  const resume = useCallback(() => {
    pause();
    if (notice) timeout.current = setTimeout(dismiss, timing.toastMs);
  }, [notice, dismiss, pause]);
  useEffect(() => {
    resume();
    return pause;
  }, [resume, pause]);
  return (
      <AnimatePresence>
        {notice && <motion.div key={notice.message} className={styles.toast}
          initial={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }}
          transition={{ duration: timing.micro }}
          onMouseEnter={pause} onMouseLeave={resume} onFocusCapture={pause}
          onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) resume(); }}>
          <span role={notice.error ? 'alert' : 'status'}>{notice.message}</span>
          {notice.undo && <button type="button" className={styles.button} onClick={() => { notice.undo?.(); dismiss(); }}>Undo</button>}
          <button type="button" className={styles.button} data-variant="ghost" aria-label="Dismiss notification" title="Dismiss notification" onClick={() => dismiss()}><X aria-hidden="true" /></button>
        </motion.div>}
      </AnimatePresence>
  );
}
