import { createCachedRequest } from './cached-request';
import { createClient } from './supabase/client';
import type { PlanInfo } from './hooks/usePlan';

const resource = createCachedRequest<PlanInfo>(60_000);
async function fetchPlan() {
  const response = await fetch('/api/me/plan', { cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Failed to load plan (${response.status})`);
  }
  return response.json() as Promise<PlanInfo>;
}

export const refreshPlan = () => {
  resource.invalidate();
  return resource.load(fetchPlan, true);
};
export function invalidatePlan() {
  resource.invalidate();
  if (subscribers > 0) void resource.load(fetchPlan);
}
export const resetPlan = () => resource.reset();
export const getPlanSnapshot = resource.getSnapshot;
export const getServerPlanSnapshot = resource.getServerSnapshot;

let subscribers = 0;
let stop: (() => void) | null = null;
let accountId: string | null | undefined;

export function subscribePlan(listener: () => void) {
  const unsubscribe = resource.subscribe(listener);
  if (subscribers++ === 0) {
    const ensureFresh = () => {
      if (subscribers > 0 && document.visibilityState !== 'hidden') void resource.load(fetchPlan);
    };
    const onChange = () => {
      resource.invalidate();
      ensureFresh();
    };
    window.addEventListener('focus', ensureFresh);
    document.addEventListener('visibilitychange', ensureFresh);
    window.addEventListener('roomsketch:plan-changed', onChange);
    window.addEventListener('roomsketch:projects-changed', onChange);
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      const nextAccount = session?.user.id ?? null;
      if (accountId !== undefined && accountId !== nextAccount) resource.reset();
      accountId = nextAccount;
      // Keep network work out of Supabase's synchronous auth callback.
      queueMicrotask(ensureFresh);
    });
    stop = () => {
      subscription.unsubscribe();
      window.removeEventListener('focus', ensureFresh);
      document.removeEventListener('visibilitychange', ensureFresh);
      window.removeEventListener('roomsketch:plan-changed', onChange);
      window.removeEventListener('roomsketch:projects-changed', onChange);
    };
  }
  // Strict Mode/remounts reuse the request; unmounting one consumer never aborts it.
  void resource.load(fetchPlan);
  return () => {
    unsubscribe();
    if (--subscribers === 0) { stop?.(); stop = null }
  };
}
