import { createCachedRequest } from '@/lib/cached-request';
import { invalidateCache, requestProjects } from '@/lib/projectCache';

afterEach(() => { jest.restoreAllMocks(); invalidateCache() });

test('concurrent consumers share one request and reuse its fresh result', async () => {
  const resource = createCachedRequest<number>(60_000);
  const fetcher = jest.fn(async () => 7);
  await Promise.all([resource.load(fetcher), resource.load(fetcher), resource.load(fetcher)]);
  await resource.load(fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(resource.getSnapshot()).toEqual({ data: 7, loading: false, error: null });
});

test('stale entries revalidate once; explicit retries bypass freshness', async () => {
  let now = 10;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const resource = createCachedRequest<number>(60_000);
  const fetcher = jest.fn(async () => now);
  await resource.load(fetcher);
  now += 60_000;
  await Promise.all([resource.load(fetcher), resource.load(fetcher)]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await resource.load(fetcher, true);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test('failed requests back off on remount and can be explicitly retried', async () => {
  const resource = createCachedRequest<number>(60_000);
  const fetcher = jest.fn<Promise<number>, []>().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(5);
  await resource.load(fetcher);
  await resource.load(fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(resource.getSnapshot().error).toBe('Offline');
  await resource.load(fetcher, true);
  expect(resource.getSnapshot()).toEqual({ data: 5, loading: false, error: null });
});

test('an invalidation during a request discards the old response and fetches the changed data once', async () => {
  const resource = createCachedRequest<number>(60_000);
  let resolve!: (value: number) => void;
  const fetcher = jest.fn<Promise<number>, []>()
    .mockImplementationOnce(() => new Promise(done => { resolve = done }))
    .mockResolvedValue(2);
  const request = resource.load(fetcher);
  await Promise.resolve();
  resource.invalidate();
  resolve(1);
  await request;
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(resource.getSnapshot().data).toBe(2);
});

test('account reset prevents a previous account response from repopulating the cache', async () => {
  const resource = createCachedRequest<string>(60_000);
  let resolve!: (value: string) => void;
  const request = resource.load(() => new Promise(done => { resolve = done }));
  await Promise.resolve();
  resource.reset();
  await resource.load(async () => 'new account');
  resolve('old account');
  await request;
  expect(resource.getSnapshot().data).toBe('new account');
});

test('dashboard remounts share one parsed project response, while different accounts stay isolated', async () => {
  const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ projects: [{ id: 'one' }] })));
  const [a, b] = await Promise.all([requestProjects('a'), requestProjects('a')]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(a).toEqual(b);
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ projects: [] })));
  expect((await requestProjects('b')).projects).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
