/** A client-side resource with a shared snapshot and one request at a time. */
export function createCachedRequest<T>(maxAgeMs: number) {
  const initial = { data: null as T | null, loading: true, error: null as string | null };
  let snapshot = initial;
  let fetchedAt: number | null = null;
  let generation = 0;
  let epoch = 0;
  let pending: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(listener => listener());
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initial,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener) };
    },
    invalidate() { fetchedAt = null; generation++ },
    reset() {
      epoch++;
      generation++;
      pending = null;
      fetchedAt = null;
      snapshot = initial;
      emit();
    },
    async load(fetcher: () => Promise<T | null>, force = false): Promise<void> {
      if (pending) return pending;
      if (!force && fetchedAt !== null && Date.now() - fetchedAt < maxAgeMs) return;
      const requestEpoch = epoch;
      snapshot = { ...snapshot, error: null };
      emit();
      const request = Promise.resolve().then(async () => {
        while (requestEpoch === epoch) {
          const version = generation;
          try {
            const data = await fetcher();
            if (requestEpoch !== epoch) return;
            // Changes during a request require one fresh result. All callers await it.
            if (version !== generation) continue;
            fetchedAt = Date.now();
            snapshot = { data, loading: false, error: null };
          } catch (error: unknown) {
            if (requestEpoch !== epoch) return;
            if (version !== generation) continue;
            // Back off on focus/remount after a failure; explicit retry bypasses this.
            fetchedAt = Date.now();
            snapshot = { ...snapshot, loading: false, error: error instanceof Error ? error.message : 'Request failed' };
          }
          emit();
          return;
        }
      }).finally(() => { if (pending === request) pending = null });
      pending = request;
      await request;
    },
  };
}
