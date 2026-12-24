// Runs the real migration SQL against PGlite with a minimal stand-in for
// Supabase's `auth` schema (auth.users + auth.uid()), so RLS policies and
// the RPCs above execute exactly as they would in a live project.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';

export async function makeDb({ through = 8 } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  // Mirrors a real Supabase project's actual starting state: pgcrypto is
  // pre-installed into the `extensions` schema, NOT `public`, before any
  // app migration ever runs. Installing it into `public` here instead (as
  // an earlier version of this harness did) would hide any migration bug
  // where a function assumes pgcrypto lives in `public` — which is exactly
  // the bug this harness missed and a real project caught. See
  // 0001_init.sql's own `create extension ... with schema extensions` and
  // every `set search_path = public, extensions` for the fix.
  await db.exec(`
    create schema if not exists extensions;
    create extension if not exists pgcrypto with schema extensions;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
    create or replace function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create role anon nologin;
    create role authenticated nologin;
    create publication supabase_realtime;
  `);
  const sql = fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  // 0002/0003 are idempotent patches whose content already lives in
  // 0001_init.sql (see each file's own header) — applying them here too
  // would be a redundant no-op, so only 0004 (the one genuinely new since
  // 0001 was last updated in place) needs to run on top.
  if (through >= 4) {
  const sql4 = fs.readFileSync(new URL('../migrations/0004_owner_security.sql', import.meta.url), 'utf8');
  await db.exec(sql4);
  }
  if (through >= 5) {
  const sql5 = fs.readFileSync(new URL('../migrations/0005_reason_validation.sql', import.meta.url), 'utf8');
  await db.exec(sql5);
  }
  if (through >= 6) {
  const sql6 = fs.readFileSync(new URL('../migrations/0006_events_rpc_only_writes.sql', import.meta.url), 'utf8');
  await db.exec(sql6);
  }
  if (through >= 7) {
  const sql7 = fs.readFileSync(new URL('../migrations/0007_discovery_literal_search.sql', import.meta.url), 'utf8');
  await db.exec(sql7);
  }
  if (through >= 8) {
  const sql8 = fs.readFileSync(new URL('../migrations/0008_atomic_tournament_creation.sql', import.meta.url), 'utf8');
  await db.exec(sql8);
  }
  return db;
}

/** Creates an auth.users row and returns helpers to run queries "as" that user (sets auth.uid()). */
export async function makeUser(db) {
  const r = await db.query(`insert into auth.users default values returning id`);
  const id = r.rows[0].id;
  return {
    id,
    async as(fn) {
      await db.exec(`set role authenticated; set app.uid = '${id}';`);
      try { return await fn(); } finally { await db.exec(`reset role; set app.uid = '';`); }
    },
  };
}

export async function asUser(db, userId, fn) {
  await db.exec(`set local role authenticated; set local app.uid = '${userId ?? ''}';`);
  return fn();
}
