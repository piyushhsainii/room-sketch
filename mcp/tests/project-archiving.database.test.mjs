import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('archiving migration preserves projects and supports reversible active-project filtering', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table public.projects(id uuid primary key, user_id uuid, name text, updated_at timestamptz default now());
      insert into public.projects(id,user_id,name) values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Existing project');`);
    const migration = await readFile(new URL('../../supabase/migrations/202611270002_project_archiving.sql', import.meta.url), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    assert.equal((await db.query('select archived from public.projects')).rows[0].archived, false);
    await db.exec('update public.projects set archived=true, archived_at=now()');
    assert.equal((await db.query('select count(*)::int as n from public.projects where archived=false')).rows[0].n, 0);
    assert.equal((await db.query('select count(*)::int as n from public.projects')).rows[0].n, 1);
    await db.exec('update public.projects set archived=false, archived_at=null');
    assert.equal((await db.query('select count(*)::int as n from public.projects where archived=false')).rows[0].n, 1);
  } finally { await db.close(); }
});
