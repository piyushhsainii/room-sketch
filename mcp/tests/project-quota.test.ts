jest.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: jest.fn() }));
jest.mock('@/lib/supabase/admin', () => ({ createSupabaseAdmin: jest.fn() }));

import { requireProjectSlot } from '@/lib/entitlements';
import { GET } from '@/app/api/me/plan/route';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createSupabaseAdmin } from '@/lib/supabase/admin';

const originalPaymentGate = process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
beforeEach(() => { process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'true'; });
afterEach(() => {
  if (originalPaymentGate === undefined) delete process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
  else process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = originalPaymentGate;
});

const owner = 'owner';
const projects = [
  { user_id: owner, archived: false },
  { user_id: owner, archived: null },
  { user_id: owner, archived: false },
  { user_id: owner, archived: true },
  { user_id: 'someone-else', archived: false },
];

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from: (table: string) => {
      let userId: string;
      let activeOnly = false;
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => { userId = value; return query; },
        or: (filter: string) => { activeOnly = filter === 'archived.is.null,archived.eq.false'; return query; },
        maybeSingle: async () => ({ data: { plan_id: 'pro', status: 'active' }, error: null }),
        then: (resolve: (value: unknown) => unknown) => resolve({
          count: projects.filter(p => p.user_id === userId && (!activeOnly || p.archived !== true)).length,
          error: null,
        }),
      };
      return query;
    },
  };
}

test('the plan badge and browser creation gate count the same three active projects', async () => {
  const db = client();
  jest.mocked(createServerSupabaseClient).mockResolvedValue(db as never);
  jest.mocked(createSupabaseAdmin).mockReturnValue(db as never);
  const response = await GET();
  expect(await response.json()).toMatchObject({ projectsUsed: 3, projectLimit: 5 });
  await expect(requireProjectSlot(db as never, owner)).resolves.toBeUndefined();
  projects.push({ user_id: owner, archived: false }, { user_id: owner, archived: false });
  try { await expect(requireProjectSlot(db as never, owner)).rejects.toMatchObject({ reason: 'projectLimit' }); }
  finally { projects.splice(-2); }
});
