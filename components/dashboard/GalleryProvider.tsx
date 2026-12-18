'use client';

import { AnimatePresence, LayoutGroup, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

type Notice = { message: string; undo?: () => void; error?: boolean };
const Feedback = createContext<{ notify: (notice: Notice) => void }>({ notify: () => {} });
export const useGalleryFeedback = () => useContext(Feedback);

/** Persists Undo notifications while a card or route unmounts. */
export function GalleryProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const reduced = useReducedMotion();
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((next: Notice) => {
    clearTimeout(timeout.current);
    setNotice(next);
  }, []);
  useEffect(() => {
    if (!notice) return;
    timeout.current = setTimeout(() => setNotice(null), timing.toastMs);
    return () => clearTimeout(timeout.current);
  }, [notice]);
  return <Feedback.Provider value={{ notify }}>
    <MotionConfig reducedMotion="user" transition={timing.spring}>
      <LayoutGroup id="project-gallery">
        {children}
      </LayoutGroup>
      <AnimatePresence>
        {notice && <motion.div key={notice.message} className={styles.toast} initial={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : timing.exitScale }} transition={{ duration: timing.micro }} onMouseEnter={() => clearTimeout(timeout.current)} onMouseLeave={() => { timeout.current = setTimeout(() => setNotice(null), timing.toastMs); }} onFocusCapture={() => clearTimeout(timeout.current)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) timeout.current = setTimeout(() => setNotice(null), timing.toastMs); }}>
          <span role={notice.error ? 'alert' : 'status'}>{notice.message}</span>
          {notice.undo && <button type="button" className={styles.button} onClick={() => { notice.undo?.(); setNotice(null); }}>Undo</button>}
          <button type="button" className={styles.button} data-variant="ghost" aria-label="Dismiss notification" title="Dismiss notification" onClick={() => setNotice(null)}><X aria-hidden="true" /></button>
        </motion.div>}
      </AnimatePresence>
    </MotionConfig>
  </Feedback.Provider>;
}
