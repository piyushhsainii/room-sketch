"use client";

import { useEffect } from "react";

/** Refresh on entry/return and explicit changes. The resource owns freshness. */
export function useVisibleRefresh(refresh: (signal: AbortSignal, force?: boolean) => Promise<void>) {
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const update = async (force = false) => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try { await refresh(controller.signal, force); }
      finally { pending = false; }
    };
    void update();
    const onReturn = () => { void update() };
    const onChange = () => { void update(true) };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("roomsketch:projects-changed", onChange);
    return () => {
      controller.abort();
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("roomsketch:projects-changed", onChange);
    };
  }, [refresh]);
}
