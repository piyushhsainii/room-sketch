jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { onAuthStateChange: (callback: (...args: any[]) => void) => {
    authCallback = callback;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  } } }),
}));

import { getPlanSnapshot, invalidatePlan, resetPlan, subscribePlan } from '@/lib/plan-resource';

let authCallback: (...args: any[]) => void;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() };

test('plan consumers, focus, remounts and auth events share fresh data without polling', async () => {
  jest.useFakeTimers();
  let now = 100;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const windowEvents = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: windowEvents });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: page });
  const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ planId: 'free', projectsUsed: 3 })));
  const cleanups: (() => void)[] = [];
  try {
    resetPlan();
    cleanups.push(subscribePlan(jest.fn()), subscribePlan(jest.fn()), subscribePlan(jest.fn()));
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getPlanSnapshot().data?.projectsUsed).toBe(3);
    windowEvents.dispatchEvent(new Event('focus'));
    page.dispatchEvent(new Event('visibilitychange'));
    cleanups.push(subscribePlan(jest.fn()));
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(120_000);
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    now += 60_000;
    windowEvents.dispatchEvent(new Event('focus'));
    page.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(2);
    invalidatePlan();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(3);
    authCallback!('SIGNED_IN', { user: { id: 'account-a' } });
    jest.runAllTicks();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(3);
    authCallback!('SIGNED_IN', { user: { id: 'account-b' } });
    jest.runAllTicks();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(4);
    cleanups.splice(0).forEach(cleanup => cleanup());
    windowEvents.dispatchEvent(new Event('focus'));
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(4);
  } finally {
    cleanups.forEach(cleanup => cleanup());
    resetPlan();
    jest.restoreAllMocks();
    jest.useRealTimers();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  }
});
