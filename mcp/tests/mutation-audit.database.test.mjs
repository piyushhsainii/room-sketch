import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('mutation audit is durable, idempotent, aggregated, and unavailable to ordinary database roles', async () => {
  const db = new PGlite();
  const actor = '00000000-0000-4000-8000-000000000001';
  const request = '00000000-0000-4000-8000-000000000002';
  const retry = '00000000-0000-4000-8000-000000000003';
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${actor}');`);
    await db.exec(await readFile(new URL('../../supabase/migrations/202611260005_mcp_mutation_audit.sql', import.meta.url), 'utf8'));
    const record = (requestId, outcome, latency) => db.query(`select public.mcp_record_mutation(
      $1,$2,'codex','apply_changes',null,null,null,$3,$4)`, [requestId, actor, outcome, latency]);
    await db.exec('set role service_role');
    await record(request, 'succeeded', 350);
    await record(request, 'succeeded', 350);
    await record(retry, 'rejected', 50);
    const { rows } = await db.query('select public.mcp_mutation_summary(7) as result');
    assert.deepEqual(rows[0].result, [{ calls: 2, client: 'codex', errors: 1, error_rate: 0.5, p95_ms: 350, tool: 'apply_changes' }]);

    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select * from public.mcp_mutation_audit'), /permission denied/);
    await assert.rejects(db.query('select public.mcp_mutation_summary(7)'), /permission denied/);
  } finally { await db.close(); }
});
