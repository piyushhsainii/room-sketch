import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';

const db = new PGlite();
const user = '00000000-0000-4000-8000-000000000001';
const client = 'test-client';
const callback = 'https://claude.ai/api/mcp/auth_callback';
const resource = 'https://roomsketch.example/api/mcp';

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${user}');
    create table public.projects(id uuid primary key);
  `);
  for (const file of ['202611190002_mcp.sql', '202611230001_mcp_oauth.sql', '202611260002_mcp_connector_oauth.sql', '202611290001_mcp_refresh_retry.sql', '202612020001_mcp_oauth_completions.sql']) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }
});
after(async () => { await db.close(); });

test('browser completion receipts are private and expire independently of consumed codes', async () => {
  await db.query(`insert into public.mcp_oauth_completions(id, code_hash, user_id)
    values ('receipt', 'code-hash', $1)`, [user]);
  const { rows } = await db.query('select completed_at, expires_at > now() as active from public.mcp_oauth_completions');
  assert.equal(rows[0].completed_at, null);
  assert.equal(rows[0].active, true);
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try { await assert.rejects(db.query('select * from public.mcp_oauth_completions'), /permission denied/); }
    finally { await db.exec('reset role'); }
  }
});

async function scalar(sql, params = []) {
  return (await db.query(sql, params)).rows[0].result;
}

test('registration persists clients and enforces the same window across calls', async () => {
  const register = id => scalar('select public.mcp_register_oauth_client($1,$2,$3,$4) as result', [id, 'Claude', [callback], 'bucket']);
  for (let index = 0; index < 15; index++) assert.equal(await register(`client-${index}`), true);
  assert.equal(await register('limited'), false);
  assert.equal(await scalar('select count(*)::int as result from public.mcp_oauth_clients'), 15);
  await db.exec('set role authenticated');
  try { await assert.rejects(db.query('select * from public.mcp_oauth_clients'), /permission denied/); }
  finally { await db.exec('reset role'); }
});

test('code and refresh grants preserve binding and consume each credential once', async () => {
  await db.query(`insert into public.mcp_oauth_codes
    (code_hash,user_id,client_id,name,redirect_uri,code_challenge,resource,scopes)
    values('test-code',$1,$2,'Claude',$3,'pkce',$4,array['projects:read'])`, [user, client, callback, resource]);
  const exchange = (challenge, audience) => scalar('select public.mcp_exchange_connector_code($1,$2,$3,$4,$5,$6,$7) as result',
    ['test-code', client, callback, challenge, audience, 'access-one', 'refresh-one']);
  assert.equal(await exchange('wrong', resource), null);
  assert.equal(await exchange('pkce', resource + '/other'), null);
  assert.deepEqual(await exchange('pkce', resource), { scopes: ['projects:read'] });
  assert.equal(await exchange('pkce', resource), null);

  const auth = hash => scalar('select public.mcp_authenticate($1) as result', [hash]);
  assert.equal((await auth('access-one')).oauth_resource, resource);
  await db.exec("update public.mcp_tokens set expires_at = now() - interval '1 second'");
  assert.equal(await auth('access-one'), null);

  const refresh = (id, audience, hash) => scalar('select public.mcp_rotate_oauth_refresh($1,$2,$3,$4,$5) as result',
    [id, audience, hash, 'refresh-two', 'access-two']);
  assert.equal(await refresh('wrong-client', resource, 'refresh-one'), null);
  assert.equal(await refresh(client, resource + '/other', 'refresh-one'), null);
  const rotated = await refresh(client, resource, 'refresh-one');
  assert.deepEqual(rotated.scopes, ['projects:read']);
  assert.ok(rotated.expires_in > 3590 && rotated.expires_in <= 3600);
  assert.equal(await auth('access-one'), null);
  assert.equal((await auth('access-two')).user_id, user);

  // Another chat or a lost HTTP response retries the same derived credentials.
  const retried = await refresh(client, resource, 'refresh-one');
  assert.deepEqual(retried.scopes, ['projects:read']);
  assert.ok(retried.expires_in > 3590 && retried.expires_in <= rotated.expires_in);
  assert.equal((await auth('access-two')).user_id, user);
  await db.exec("update public.mcp_oauth_used_refresh_tokens set consumed_at = now() - interval '31 seconds'");
  assert.equal(await refresh(client, resource, 'refresh-one'), null);
  assert.equal(await auth('access-two'), null);
  assert.equal(await refresh(client, resource, 'refresh-two'), null);
});

test('revocation clears the access and refresh credentials on the same connection', async () => {
  await db.query(`insert into public.mcp_oauth_codes
    (code_hash,user_id,client_id,name,redirect_uri,code_challenge,resource,scopes)
    values('revocation-code',$1,$2,'Claude',$3,'pkce',$4,array['projects:read'])`, [user, client, callback, resource]);
  await scalar('select public.mcp_exchange_connector_code($1,$2,$3,$4,$5,$6,$7) as result',
    ['revocation-code', client, callback, 'pkce', resource, 'revocation-access', 'revocation-refresh']);
  await db.query('select public.mcp_revoke_oauth_credential($1,$2,$3)', [client, resource, 'revocation-refresh']);
  assert.equal(await scalar('select public.mcp_authenticate($1) as result', ['revocation-access']), null);
  assert.equal(await scalar('select public.mcp_rotate_oauth_refresh($1,$2,$3,$4,$5) as result',
    [client, resource, 'revocation-refresh', 'new-refresh', 'new-access']), null);
});

test('a replay with different replacement credentials still revokes within the retry window', async () => {
  await db.query(`insert into public.mcp_oauth_codes
    (code_hash,user_id,client_id,name,redirect_uri,code_challenge,resource,scopes)
    values('replay-code',$1,$2,'Codex',$3,'pkce',$4,array['projects:read'])`, [user, client, callback, resource]);
  await scalar('select public.mcp_exchange_connector_code($1,$2,$3,$4,$5,$6,$7) as result',
    ['replay-code', client, callback, 'pkce', resource, 'replay-access', 'replay-refresh']);
  const rotate = (access, refresh) => scalar('select public.mcp_rotate_oauth_refresh($1,$2,$3,$4,$5) as result',
    [client, resource, 'replay-refresh', refresh, access]);
  assert.ok(await rotate('replacement-access', 'replacement-refresh'));
  assert.equal(await rotate('different-access', 'different-refresh'), null);
  assert.equal(await scalar('select public.mcp_authenticate($1) as result', ['replacement-access']), null);
});
