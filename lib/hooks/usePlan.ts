// PATH: lib/hooks/usePlan.ts
"use client";

import { useState, useCallback } from "react";
import { useVisibleRefresh } from "./useVisibleRefresh";

export type PlanInfo = {
  paymentGateEnabled: boolean;
  planId: "free" | "pro";
  planLabel: string;
  projectLimit: number | null;
  projectsUsed: number;
  features: string[];
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
};

export function usePlan() {
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const refresh = useCallback((signal?: AbortSignal) => {
    setError(null);
    return fetch("/api/me/plan", { cache: "no-store", signal })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 401) {
            setPlan(null);
            return;
          }
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `Failed to load plan (${res.status})`);
        }
        const data = await res.json();
        if (!signal?.aborted) setPlan(data);
      })
      .catch((err) => { if (!signal?.aborted) setError(err.message); })
      .finally(() => { if (!signal?.aborted) setLoading(false); });
  }, []);

  useVisibleRefresh(refresh);

  const atProjectLimit =
    plan?.projectLimit != null && plan.projectsUsed >= plan.projectLimit;

  async function cancelSubscription(): Promise<boolean> {
    setCanceling(true);
    setCancelError(null);
    try {
      const res = await fetch("/api/subscription/cancel", { method: "POST" });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error ?? `Cancel failed (${res.status})`);
      await refresh(); // pick up cancelAtPeriodEnd: true immediately
      return true;
    } catch (err: any) {
      setCancelError(err.message);
      return false;
    } finally {
      setCanceling(false);
    }
  }

  return {
    plan,
    loading,
    error,
    atProjectLimit,
    refresh,
    cancelSubscription,
    canceling,
    cancelError,
  };
}
