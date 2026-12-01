// PATH: lib/hooks/usePlan.ts
"use client";

import { useState, useSyncExternalStore } from "react";
import { getPlanSnapshot, getServerPlanSnapshot, refreshPlan, subscribePlan } from '../plan-resource';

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
  const { data: plan, loading, error } = useSyncExternalStore(subscribePlan, getPlanSnapshot, getServerPlanSnapshot);
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const refresh = refreshPlan;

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
