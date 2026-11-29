import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test, before, after, beforeEach } from 'node:test';

// Execute the actual migration/functions against isolated embedded Postgres.
// The minimal fixture represents only the existing tables these functions use.
const db = new PGlite();
const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const token = '00000000-0000-4000-8000-000000000003';
const project = '00000000-0000-4000-8000-000000000004';
const request = '00000000-0000-4000-8000-000000000005';

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${owner}'),('${other}');
    create table public.projects(
      id uuid primary key, user_id uuid not null references auth.users(id), name text,
      status text, floorplan_url text, workspace_enabled boolean, archived boolean,
      floorplan_editor_state jsonb, scene_json jsonb, workspace_config jsonb, updated_at timestamptz default now()
    );
    grant all on public.projects to service_role;
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/202611190002_mcp.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/202611230001_mcp_oauth.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/202611260001_project_revisions.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/202611260003_mcp_custom_objects.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/202611270003_active_project_quota.sql', import.meta.url), 'utf8'));
});
after(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec('truncate public.project_revisions, public.mcp_operations, public.mcp_tokens, public.projects, public.mcp_oauth_codes, public.mcp_custom_object_approvals, public.project_custom_objects;');
  await db.query(`insert into public.mcp_tokens(id,user_id,name,token_hash,scopes,expires_at)
    values($1,$2,'Test','hash',array['projects:read','projects:write'],now()+interval '1 day')`, [token, owner]);
});

async function auth(hash = 'hash') {
  return (await db.query('select public.mcp_authenticate($1) as result', [hash])).rows[0].result;
}
async function write(overrides = {}) {
  const args = { create: true, base: null, hash: 'payload', request, project, token,
    document: { revision: 'revision-1' }, result: { project_id: project, revision: 'revision-1' }, limit: 5, ...overrides };
  return (await db.query(`select public.mcp_write_project($1,$2,$3,$4,$5,'Test',$6,$7,$8,$9,$10,$11) as result`, [
    args.token, args.request, args.hash, args.project, args.create, args.base,
    JSON.stringify(args.document), JSON.stringify({ rooms: [] }), JSON.stringify({}), JSON.stringify(args.result), args.limit,
  ])).rows[0].result;
}

test('archived projects free a slot while legacy null archive flags still count', async () => {
  await db.query('insert into public.projects(id,user_id,name,archived) values($1,$2,$3,true)', [other, owner, 'Archived']);
  await write({ limit: 1 });
  await assert.rejects(write({ limit: 1, request: '00000000-0000-4000-8000-000000000006',
    project: '00000000-0000-4000-8000-000000000007' }), /project_limit/);
  await db.query('update public.projects set archived = true where id = $1', [project]);
  await write({ limit: 1, request: '00000000-0000-4000-8000-000000000006',
    project: '00000000-0000-4000-8000-000000000007' });
});

test('a null project limit permits additional projects without changing token authorization', async () => {
  await db.query(`insert into public.projects(id,user_id,name) select gen_random_uuid(), $1, 'Existing' from generate_series(1,6)`, [owner]);
  await assert.rejects(write({ limit: 5 }), /project_limit/);
  await write({ limit: null });
  assert.equal((await db.query('select count(*)::int as n from public.projects where user_id=$1', [owner])).rows[0].n, 7);
  await assert.rejects(write({ limit: null, token: other, request: '00000000-0000-4000-8000-000000000006' }), /unauthorized/);
});

test('migration authenticates active tokens and rejects missing, expired, and revoked credentials', async () => {
  assert.equal((await auth()).user_id, owner);
  assert.equal(await auth('missing'), null);
  await db.query('update public.mcp_tokens set expires_at = now() - interval \'1 second\'');
  assert.equal(await auth(), null);
  await db.query('update public.mcp_tokens set expires_at = now() + interval \'1 day\', revoked_at = now()');
  assert.equal(await auth(), null);
});
test('rate limits persist across invocations and reset after the window', async () => {
  await db.exec('update public.mcp_tokens set rate_count = 120');
  assert.equal((await auth()).rate_limited, true);
  await db.exec("update public.mcp_tokens set rate_window = now() - interval '2 minutes'");
  assert.equal((await auth()).id, token);
});

test('custom asset creation requires an exact owner approval and consumes it once in the same transaction', async () => {
  await write();
  const proposal = '00000000-0000-4000-8000-000000000071';
  const hash = 'a'.repeat(64);
  const approve = async (user = owner, id = proposal) => (await db.query(`select public.mcp_approve_custom_object($1,$2,$3,$4,$5,now()+interval '10 minutes') as result`,
    [id, project, user, token, hash])).rows[0].result;
  const create = async (useHash = hash, useTriangleCount = 12, id = proposal, replaces = null) => (await db.query('select public.mcp_create_custom_object($1,$2,$3,$4,$5,$6,$7,$8,$9) as result',
    [id, project, owner, token, useHash, JSON.stringify({ name: 'Plinth' }), new Uint8Array(32), useTriangleCount, replaces])).rows[0].result;
  await assert.rejects(create(), /approval_required/);
  assert.equal(await approve(other), false);
  assert.equal(await approve(), true);
  await assert.rejects(create('b'.repeat(64)), /approval_required/);
  await assert.rejects(create(hash, 20001), /triangle_count/);
  assert.equal((await db.query('select consumed_at from public.mcp_custom_object_approvals')).rows[0].consumed_at, null);
  assert.deepEqual(await create(), { asset_id: `custom-${proposal}`, library_id: proposal, version: 1, replayed: false });
  assert.deepEqual(await create(), { asset_id: `custom-${proposal}`, library_id: proposal, version: 1, replayed: true });
  assert.equal((await db.query('select count(*)::int as n from public.project_custom_objects')).rows[0].n, 1);
  const revision = '00000000-0000-4000-8000-000000000072';
  await assert.rejects(create(hash, 12, revision, proposal), /approval_required/);
  assert.equal(await approve(owner, revision), true);
  assert.deepEqual(await create(hash, 12, revision, proposal), { asset_id: `custom-${revision}`, library_id: proposal, version: 2, replayed: false });
  const archive = id => db.query('select public.mcp_archive_custom_object($1,$2,$3,$4) as result', [id, project, owner, token]);
  await assert.rejects(archive(proposal), /custom_asset_changed/);
  assert.equal((await archive(revision)).rows[0].result.replayed, false);
  assert.equal((await archive(revision)).rows[0].result.replayed, true);
  assert.equal((await db.query('select count(*)::int as n from public.project_custom_objects where archived_at is not null')).rows[0].n, 2);
  await db.query('update public.mcp_tokens set revoked_at = now()');
  await assert.rejects(create(), /unauthorized/);
});
test('create retries return the same receipt without duplicating projects', async () => {
  const first = await write();
  assert.deepEqual(await write(), first);
  assert.equal((await db.query('select count(*)::int as n from public.projects')).rows[0].n, 1);
  await assert.rejects(write({ hash: 'different' }), /idempotency_conflict/);
});
test('writes atomically update derived documents and reject stale revisions without a receipt', async () => {
  await write();
  const updateRequest = '00000000-0000-4000-8000-000000000006';
  await write({ create: false, request: updateRequest, base: 'revision-1', document: { revision: 'revision-2' }, result: { revision: 'revision-2' } });
  await assert.rejects(write({ create: false, request: '00000000-0000-4000-8000-000000000007', base: 'revision-1' }), /revision_conflict/);
  const saved = (await db.query('select floorplan_editor_state,scene_json from public.projects')).rows[0];
  assert.equal(saved.floorplan_editor_state.revision, 'revision-2');
  assert.deepEqual(saved.scene_json, { rooms: [] });
  assert.equal((await db.query('select count(*)::int as n from public.mcp_operations')).rows[0].n, 2);
});
test('editor and MCP saves atomically capture source, parent and entity changes', async () => {
  const floorplan = x => ({ floors: [{ id: 'floor', state: { furniture: [{ id: 'chair', x }] } }] });
  await write({ document: { revision: 'revision-1', projectFloorPlan: floorplan(2) } });
  await db.query('update public.projects set floorplan_editor_state = $1, updated_at = now() where id = $2',
    [JSON.stringify({ revision: 'revision-2', projectFloorPlan: floorplan(4) }), project]);
  const rejectedRequest = '00000000-0000-4000-8000-000000000007';
  await assert.rejects(write({ create: false, base: 'revision-1', request: rejectedRequest }), /revision_conflict/);
  const rows = (await db.query('select revision,parent_revision,source,request_id,summary from public.project_revisions order by sequence')).rows;
  assert.deepEqual(rows.map(({ revision, parent_revision, source, request_id }) => [revision, parent_revision, source, request_id]), [
    ['revision-1', null, 'mcp', request], ['revision-2', 'revision-1', 'editor', null],
  ]);
  assert.deepEqual(rows[1].summary, { counts: { added: 0, modified: 1, removed: 0 }, more: false,
    entities: [{ action: 'modified', floor_id: 'floor', kind: 'furniture', id: 'chair' }] });
});

test('revision cleanup retains the latest snapshot and expires old receipts', async () => {
  await write();
  const newRequest = '00000000-0000-4000-8000-000000000006';
  await write({ create: false, base: 'revision-1', request: newRequest, document: { revision: 'revision-2' },
    result: { revision: 'revision-2' } });
  await db.exec("update public.project_revisions set created_at = now() - interval '91 days'; update public.mcp_operations set created_at = now() - interval '25 hours';");
  await db.exec('select public.cleanup_roomsketch_revisions()');
  assert.deepEqual((await db.query('select revision from public.project_revisions')).rows, [{ revision: 'revision-2' }]);
  assert.deepEqual((await db.query('select request_id from public.mcp_operations')).rows, []);
});
test('database checks ownership, token scope, project restriction, and revocation at commit', async () => {
  await write();
  await db.query('update public.projects set user_id = $1', [other]);
  await assert.rejects(write({ create: false, request: '00000000-0000-4000-8000-000000000008', base: 'revision-1' }), /not_found/);
  await db.exec("update public.mcp_tokens set scopes = array['projects:read']");
  await assert.rejects(write(), /insufficient_scope/);
  await db.query("update public.mcp_tokens set scopes = array['projects:read','projects:write'], project_ids = array[$1::uuid]", [project]);
  await assert.rejects(write(), /insufficient_scope/);
  await db.exec('update public.mcp_tokens set project_ids = null, revoked_at = now()');
  await assert.rejects(write(), /unauthorized/);
});
test('plan limits reject new projects without inserting partial state', async () => {
  await assert.rejects(write({ limit: 0 }), /project_limit/);
  assert.equal((await db.query('select count(*)::int as n from public.projects')).rows[0].n, 0);
  assert.equal((await db.query('select count(*)::int as n from public.mcp_operations')).rows[0].n, 0);
});
test('browser database roles cannot read token hashes or execute privileged MCP functions', async () => {
  await db.exec('set role authenticated');
  try {
    await assert.rejects(db.query('select token_hash from public.mcp_tokens'), /permission denied/);
    await assert.rejects(db.query("select public.mcp_authenticate('hash')"), /permission denied/);
    await assert.rejects(db.query('select code_hash from public.mcp_oauth_codes'), /permission denied/);
    await assert.rejects(db.query("select public.mcp_exchange_code('a','b','c','d','e','f')"), /permission denied/);
  } finally { await db.exec('reset role'); }
});

test('OAuth exchanges only the matching grant and consumes the code once', async () => {
  const callback = 'http://localhost:1234/callback';
  const resource = 'https://roomsketch.example/api/mcp';
  await db.query(`insert into public.mcp_oauth_codes
    (code_hash, user_id, client_id, name, redirect_uri, code_challenge, resource, scopes)
    values ('code', $1, 'client', 'Codex', $2, 'challenge', $3, array['projects:read'])`, [owner, callback, resource]);
  const args = ['code', 'client', callback, 'challenge', resource, 'access-hash'];
  const exchange = async (params = args) => (await db.query(
    'select public.mcp_exchange_code($1,$2,$3,$4,$5,$6) as result', params,
  )).rows[0].result;
  for (const binding of [1, 2, 3, 4]) {
    const invalid = [...args];
    invalid[binding] = 'wrong';
    assert.equal(await exchange(invalid), null);
  }
  assert.deepEqual(await exchange(), { scopes: ['projects:read'] });
  assert.equal(await exchange(), null);
  assert.equal((await auth('access-hash')).oauth_resource, resource);
  assert.equal((await auth('access-hash')).user_id, owner);
  assert.equal((await auth()).oauth_resource, null);
});
