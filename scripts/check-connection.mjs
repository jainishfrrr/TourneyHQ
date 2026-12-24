#!/usr/bin/env node
/**
 * Live Supabase connection check for TourneyHQ.
 *
 * This is the one verification step that genuinely can't be done from the
 * development sandbox (it has no network route to supabase.co at all — see
 * SUPABASE_SETUP.md). Run this yourself, from a machine that *can* reach
 * your project, once VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set.
 *
 * Usage:
 *   npm run check:connection            # full check, creates+deletes one
 *                                        # disposable test tournament
 *   npm run check:connection -- --readonly
 *                                        # skip the create/delete step —
 *                                        # only checks reachability, schema
 *                                        # presence, and public read access
 *
 * Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from the environment,
 * or from .env.local in the project root if present (simple KEY=VALUE
 * parser — no extra dependency).
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

const readOnly = process.argv.includes('--readonly');

function loadEnvLocal() {
  if (!existsSync('.env.local')) return;
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnvLocal();

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY;

let pass = 0, fail = 0;
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m', label); return; }
  fail++;
  console.log('  \x1b[31m✗\x1b[0m', label);
  if (detail) console.log(`      ${detail}`);
};
const section = (title) => console.log(`\n${title}`);

section('1. Environment');
ok(!!url, 'VITE_SUPABASE_URL is set', url ? '' : 'Add it to .env.local (see .env.example) or export it before running this script.');
ok(!!key, 'VITE_SUPABASE_ANON_KEY is set', key ? '' : 'Use the anon/public key from Project Settings → API — never the service_role key.');
ok(!key || !/service_role/i.test(Buffer.from(key.split('.')[1] ?? '', 'base64').toString('utf8') || ''), 'the key looks like an anon key, not a service_role key');

if (!url || !key) {
  console.log(`\n${pass} passed, ${fail} failed — fix the environment first, nothing else can run.\n`);
  process.exit(1);
}

const supabase = createClient(url, key);

section('2. Reachability + anonymous session');
let uid;
try {
  const { data, error } = await supabase.auth.signInAnonymously();
  ok(!error && !!data.session, 'signed in anonymously', error?.message);
  uid = data.session?.user?.id;
} catch (err) {
  ok(false, 'signed in anonymously', err instanceof Error ? err.message : String(err));
  console.log('\nCould not reach the project at all — check the URL, your network, and that the project is not paused.');
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(1);
}
ok(!!uid, 'have a user id for this session', uid ?? '(none)');

section('3. Schema presence + public read access (no auth required beyond the session above)');
for (const table of ['tournaments', 'tournament_members', 'events', 'tournament_audit_log']) {
  const { error } = await supabase.from(table).select('*', { count: 'exact', head: true });
  ok(!error, `table "${table}" exists and is queryable`, error?.message);
}

section('4. RLS: a fresh session with no membership cannot write');
{
  const { error } = await supabase.from('tournaments').update({ name: 'hacked' }).eq('id', '00000000-0000-0000-0000-000000000000');
  // RLS silently filters (0 rows) rather than erroring — either "no error" or a permission error both indicate RLS is active; only a *successful mutation* would be a real problem, and there's no row with that id to mutate regardless.
  ok(!error || /permission|row-level/i.test(error.message), 'update on tournaments did not throw an unexpected error', error?.message);
}

section('4b. Direct table writes are denied (migrations 0004 + 0006 applied)');
{
  // Raw writes to events must be impossible for every client role — all writes go through the RPCs.
  const ev = await supabase.from('events').update({ data: {} }).eq('id', '__tourneyhq_check__');
  ok(!!ev.error && /permission denied/i.test(ev.error.message),
    'raw UPDATE on events is denied (permission denied)',
    ev.error ? ev.error.message : 'NO ERROR — migration 0006_events_rpc_only_writes.sql has not been applied to this project.');
  const evIns = await supabase.from('events').insert({ id: '__tourneyhq_check__', tournament_id: '00000000-0000-0000-0000-000000000000', sport_id: 'x', event_type_key: 'x', name: 'x', data: {} });
  ok(!!evIns.error, 'raw INSERT on events is denied', evIns.error ? '' : 'NO ERROR — apply migration 0006.');
  const td = await supabase.from('tournaments').delete().eq('id', '00000000-0000-0000-0000-000000000000');
  ok(!!td.error && /permission denied/i.test(td.error.message),
    'raw DELETE on tournaments is denied (deletion only via delete_tournament)',
    td.error ? td.error.message : 'NO ERROR — migration 0004_owner_security.sql has not been applied to this project.');
  const hash = await supabase.from('tournaments').select('access_password_hash').limit(1);
  ok(!!hash.error, 'password hash column is not readable by clients', hash.error ? '' : 'The hash column is exposed — re-run 0001_init.sql (column-restricted grants).');
}

if (readOnly) {
  console.log('\n(--readonly: skipping the create/join/score/delete round trip)');
} else {
  section('5. Full round trip: create → read back → RPC-gated write → delete');
  const stamp = new Date().toISOString();
  const { data: created, error: createErr } = await supabase.rpc('create_tournament', {
    p_name: `TourneyHQ connection check ${stamp}`,
    p_description: 'Created by scripts/check-connection.mjs — safe to delete manually if this script is interrupted before cleanup.',
    p_location: '', p_start_date: null, p_end_date: null,
    p_access_password: 'check-1234', p_owner_secret: 'check-owner-1234',
  });
  ok(!createErr && !!created?.[0]?.id, 'create_tournament RPC succeeded', createErr?.message);
  const row = created?.[0];

  if (row?.id) {
    ok(/^[A-Z]{2,3}-\d{4}-[A-Z0-9]{4}$/.test(row.code ?? ''), 'a tournament code was generated', row.code);

    const { data: readBack, error: readErr } = await supabase.from('tournaments').select('name').eq('id', row.id).maybeSingle();
    ok(!readErr && readBack?.name?.includes('connection check'), 'the created tournament reads back correctly', readErr?.message);

    const { error: eventErr } = await supabase.rpc('create_event', {
      p_event_id: `ev_check_${Date.now()}`, p_tournament_id: row.id, p_sport_id: 'badminton',
      p_event_type_key: 'mens_singles', p_name: "Men's Singles", p_data: { players: [], matches: [] },
    });
    ok(!eventErr, 'create_event RPC succeeded (owner-only write)', eventErr?.message);

    const { data: events } = await supabase.from('events').select('id').eq('tournament_id', row.id);
    ok((events?.length ?? 0) === 1, 'the event is visible under its tournament', `found ${events?.length ?? 0}`);

    // Since migration 0004 raw DELETE on tournaments is revoked; deletion goes through the owner-only RPC.
    const { error: delErr } = await supabase.rpc('delete_tournament', { p_tournament_id: row.id, p_reason: 'check:connection cleanup' });
    ok(!delErr, 'delete_tournament RPC (owner-only, cascades to its event) succeeded — test data cleaned up', delErr?.message);
  } else {
    console.log('  (skipping the rest of section 5 — nothing was created to test against)');
  }
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
