jest.mock('@dodopayments/nextjs', () => ({
  Checkout: jest.fn(() => jest.fn(async () => new Response('checkout'))),
  CustomerPortal: jest.fn(() => jest.fn(async () => new Response('portal'))),
}));

import { getEntitlements, requireFeature, requireProjectSlot } from '@/lib/entitlements';
import { paymentGateEnabled } from '@/lib/payment-gate';
import { checkCanGenerate, incrementUsage } from '@/lib/planGate';
import { POST } from '@/app/checkout/route';
import { GET } from '@/app/customer-portal/route';
import { Checkout, CustomerPortal } from '@dodopayments/nextjs';
import { NextRequest } from 'next/server';

const original = process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
  else process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = original;
  jest.clearAllMocks();
});

function subscription(planId: string, status = 'active') {
  const query: { select: jest.Mock; eq: jest.Mock; maybeSingle: jest.Mock } = {
    select: jest.fn(() => query), eq: jest.fn(() => query),
    maybeSingle: jest.fn(async () => ({ data: { plan_id: planId, status }, error: null })),
  };
  return { from: jest.fn(() => query) };
}

test.each([undefined, 'false'])('free mode (%s) unlocks every paid feature and project slots without reading subscriptions', async flag => {
  if (flag === undefined) delete process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
  else process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = flag;
  const db = { from: jest.fn(() => { throw new Error('must not query billing'); }) };
  expect(paymentGateEnabled()).toBe(false);
  const plan = await getEntitlements(db as never, 'user');
  expect(plan.projectLimit).toBe(Infinity);
  for (const feature of ['export3d', 'glbImport', 'fullMaterials'] as const) {
    await expect(requireFeature(db as never, 'user', feature)).resolves.toBeUndefined();
  }
  await expect(requireProjectSlot(db as never, 'user')).resolves.toBeUndefined();
  expect(db.from).not.toHaveBeenCalled();
  await expect(checkCanGenerate('user', 'render')).resolves.toEqual({ allowed: true });
  await expect(checkCanGenerate('user', 'video')).resolves.toEqual({ allowed: true });
  await expect(incrementUsage('user', 'render')).resolves.toBeUndefined();
});

test('switching payments on restores paid subscription permissions and free limits', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'true';
  expect(paymentGateEnabled()).toBe(true);
  expect((await getEntitlements(subscription('free') as never, 'user')).projectLimit).toBe(1);
  await expect(requireFeature(subscription('free') as never, 'user', 'export3d')).rejects.toMatchObject({ reason: 'export3d' });
  await expect(requireFeature(subscription('pro') as never, 'user', 'export3d')).resolves.toBeUndefined();
  expect((await getEntitlements(subscription('pro', 'canceled') as never, 'user')).id).toBe('free');
});

test('billing routes do not initialize the payment provider when payments are off', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'false';
  expect((await POST(new NextRequest('http://localhost/checkout', { method: 'POST' }))).status).toBe(403);
  expect((await GET(new NextRequest('http://localhost/customer-portal'))).status).toBe(403);
  expect(Checkout).not.toHaveBeenCalled();
  expect(CustomerPortal).not.toHaveBeenCalled();
});

test('billing routes delegate to the payment provider when payments are on', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'true';
  expect(await (await POST(new NextRequest('http://localhost/checkout', { method: 'POST' }))).text()).toBe('checkout');
  expect(await (await GET(new NextRequest('http://localhost/customer-portal'))).text()).toBe('portal');
});
