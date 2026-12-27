'use client';

import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

const GalleryToast = dynamic(() => import('./GalleryToast'));

export type Notice = { message: string; undo?: () => void; error?: boolean };
const Feedback = createContext<{ notify: (notice: Notice) => void }>({ notify: () => {} });
export const useGalleryFeedback = () => useContext(Feedback);

/** Persist Undo across navigation without loading gallery animations on every route. */
export function GalleryProvider({ children }: { children: ReactNode }) {
  // Load on first notification, then keep the host mounted for exit animations.
  const [notice, setNotice] = useState<Notice | null>();
  const dismiss = useCallback(() => setNotice(null), []);
  return <Feedback.Provider value={{ notify: setNotice }}>
    {children}
    {notice !== undefined && <GalleryToast notice={notice} dismiss={dismiss} />}
  </Feedback.Provider>;
}
