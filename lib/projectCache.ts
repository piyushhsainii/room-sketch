import { PlanId } from "./plan";

type MeResponse = {
  authed: boolean;
  email: string;
  plan: PlanId;
};

type CacheShape = { projects: any[]; me: MeResponse; fetchedAt: number };

let cache: CacheShape | null = null;
const requests = new Map<string, Promise<{ status: number; projects: any[] }>>();
const STALE_MS = 60_000; // tune as needed

export function getCache(): CacheShape | null {
  return cache;
}

export function setCache(data: { projects: any[]; me: MeResponse }) {
  cache = { ...data, fetchedAt: Date.now() };
}

export function isStale(): boolean {
  return !cache || Date.now() - cache.fetchedAt > STALE_MS;
}

export function invalidateCache() {
  cache = null;
}

/** Share the parsed response across remounts without aborting other consumers. */
export function requestProjects(account: string) {
  const pending = requests.get(account);
  if (pending) return pending;
  const request = fetch('/api/projects', { cache: 'no-store' }).then(async response => {
    if (response.status === 401) return { status: 401, projects: [] };
    if (!response.ok) throw new Error('Failed to load projects.');
    const body = await response.json();
    return { status: response.status, projects: body.projects as any[] };
  }).finally(() => { if (requests.get(account) === request) requests.delete(account) });
  requests.set(account, request);
  return request;
}
