'use client';

import { AnimatePresence, LayoutGroup, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { cardMotion as timing } from './project-card.motion';
import styles from './ProjectCard.module.css';

type Notice = { message: string; undo?: () => void; error?: boolean };
type Preview = { id: string; src: string; from: string };
const Feedback = createContext<{ notify: (notice: Notice) => void; preview: (id: string, src: string) => void }>({ notify: () => {}, preview: () => {} });
export const useGalleryFeedback = () => useContext(Feedback);

/** Persists Undo and the shared thumbnail while a card or route unmounts. */
export function GalleryProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const pathname = usePathname();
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
  useEffect(() => {
    if (!preview) return;
    // Keep the arriving thumbnail visible through the route's first paint.
    const timer = setTimeout(() => setPreview(null), pathname !== preview.from ? timing.layout * 1000 : timing.toastMs);
    return () => clearTimeout(timer);
  }, [preview, pathname]);
  return <Feedback.Provider value={{ notify, preview: (id, src) => setPreview({ id, src, from: pathname }) }}>
    <MotionConfig reducedMotion="user" transition={timing.spring}>
      <LayoutGroup id="project-gallery">
        {children}
        <AnimatePresence>
          {preview && <motion.div key="preview" className={styles.transitionPreview} initial={{ opacity: reduced ? 0 : 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: timing.standard }} aria-hidden="true">
            <motion.img src={preview.src} alt="" layoutId={reduced ? undefined : `project-thumbnail-${preview.id}`} transition={{ duration: timing.layout, ease: timing.entrance }} />
          </motion.div>}
        </AnimatePresence>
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
