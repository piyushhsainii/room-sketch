import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';

const db = new PGlite();
const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const run = '00000000-0000-4000-8000-000000000003';
const snapshot = { revision: null, projectFloorPlan: { floors: [{ id: 'ground' }] } };
const migration = new URL('../../supabase/migrations/202612010002_live_agent_checkpoints.sql', import.meta.url);

before(async () => {
  // Minimal Phase 1 fixture: ownership, TTL, ordered events and the committed notification boundary.
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.agent_runs(id uuid primary key,owner_id uuid not null,phase text default 'building',
      sequence bigint not null default 0,checkpoint_version integer not null default 0,
      expires_at timestamptz not null default now()+interval '1 day');
    alter table public.agent_runs enable row level security;
    grant select on public.agent_runs to authenticated;
    create policy owner_read on public.agent_runs for select to authenticated using(owner_id=auth.uid());
    create function public.agent_run_event(p_run uuid,p_owner uuid,p_phase text,p_key text,
      p_checkpoint integer default null,p_revision text default null,p_project uuid default null)
      returns void language plpgsql as $$ begin
        update public.agent_runs set sequence=sequence+1,phase=p_phase,checkpoint_version=p_checkpoint
        where id=p_run and owner_id=p_owner;
      end $$;
    insert into public.agent_runs(id,owner_id) values('${run}','${owner}');`);
  await db.exec(await readFile(migration, 'utf8'));
});
after(async () => { await db.close(); });
const scalar = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
const write = (batch, final = false, user = owner, doc = snapshot) => scalar(
  'select public.agent_write_checkpoint($1,$2,$3,$4,$5,$6) as result', [run, user, batch, final, doc, ['hall']]);

test('private checkpoints precede saved project, versions serialize and old batches do not regress', async () => {
  assert.equal(await write(1), 1);
  assert.equal(await write(3), 2);
  assert.equal(await write(2), null);
  assert.equal(await write(3), null);
  assert.equal(await write(3, true), 3);
  assert.equal(await scalar('select sequence::int as result from public.agent_runs'), 3);
  assert.equal(await scalar('select checkpoint_version as result from public.agent_runs'), 3);
  assert.equal(await scalar('select phase as result from public.agent_runs'), 'preview_ready');
  assert.equal(await scalar('select sequence::int as result from public.agent_run_checkpoints where version=3'), 3);
});

test('RLS permits the owner and denies other accounts/anonymous writes', async () => {
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}'`);
  assert.equal(await scalar('select count(*)::int as result from public.agent_run_checkpoints'), 3);
  await assert.rejects(write(4), /permission denied/);
  await db.exec(`set request.jwt.claim.sub='${other}'`);
  assert.equal(await scalar('select count(*)::int as result from public.agent_run_checkpoints'), 0);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from public.agent_run_checkpoints'), /permission denied/);
  await db.exec('reset role');
  await assert.rejects(write(4, false, other), /run_not_found/);
});

test('retention is bounded; malformed and oversize snapshots roll back their version', async () => {
  assert.equal(await write(4), 4);
  assert.equal(await scalar('select min(version) as result from public.agent_run_checkpoints'), 2);
  assert.equal(await scalar('select count(*)::int as result from public.agent_run_checkpoints'), 3);
  await assert.rejects(write(5, false, owner, {}), /invalid_checkpoint/);
  await assert.rejects(write(5, false, owner, { ...snapshot, extra: 'x'.repeat(4194304) }), /invalid_checkpoint/);
  assert.equal(await scalar('select checkpoint_version as result from public.agent_runs'), 4);
});

test('committed runs reject late geometry; expired snapshots are unreadable and cleaned', async () => {
  await db.exec("update public.agent_runs set phase='saved'");
  assert.equal(await write(5), null);
  await db.exec("update public.agent_runs set phase='building',expires_at=now()-interval '1 second'");
  assert.equal(await write(6), null);
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}'`);
  assert.equal(await scalar('select count(*)::int as result from public.agent_run_checkpoints'), 0);
  await db.exec('reset role');
  assert.equal(await scalar('select public.agent_cleanup_checkpoints() as result'), 3);
  assert.equal(await scalar('select count(*)::int as result from public.agent_run_checkpoints'), 0);
});
