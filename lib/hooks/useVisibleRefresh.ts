"use client";

import { useEffect } from "react";

/** Refresh remote changes while the page is visible, without overlapping requests. */
export function useVisibleRefresh(refresh: (signal: AbortSignal) => Promise<void>) {
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const update = async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try { await refresh(controller.signal); }
      finally { pending = false; }
    };
    void update();
    const timer = window.setInterval(() => void update(), 5000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("roomsketch:projects-changed", update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("roomsketch:projects-changed", update);
    };
  }, [refresh]);
}
