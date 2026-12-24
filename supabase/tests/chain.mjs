// Migration-chain check on PGlite: (a) every migration file applies in numeric order on a
// fresh Supabase-like project, (b) re-applying 0002..0008 is harmless (idempotent), (c) the
// read-only verify_applied.sql fingerprint script reports exactly which migrations are present.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
const dir = new URL('../migrations/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
const verify = fs.readFileSync(new URL('../verify_applied.sql', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, d = '') => { c ? (pass++, console.log('  ✓', l)) : (fail++, console.log('  ✗', l, d)); };

async function fresh() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
    create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
    create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create role anon nologin; create role authenticated nologin; create publication supabase_realtime;`);
  return db;
}
const apply = async (db, f) => db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
const status = async (db) => Object.fromEntries((await db.query(verify.split('-- Extra safety checks')[0])).rows.map((r) => [r.migration.slice(0, 4), r.applied]));

console.log('\nMigration chain');
ok(files.length === 8 && files[0].startsWith('0001') && files[7].startsWith('0008'), `found migrations ${files.map((f) => f.slice(0, 4)).join(', ')}`);

let db = await fresh();
let st = await status(db);
ok(Object.values(st).every((v) => v === false), 'empty project: no migration fingerprint reports applied');

for (const f of files) {
  try { await apply(db, f); ok(true, `apply ${f}`); } catch (e) { ok(false, `apply ${f}`, e.message); }
}
st = await status(db);
ok(Object.values(st).length === 8 && Object.values(st).every(Boolean), 'after 0001–0008: every fingerprint reports applied', JSON.stringify(st));

for (const f of files.slice(1)) {
  try { await apply(db, f); ok(true, `re-apply ${f} is harmless`); } catch (e) { ok(false, `re-apply ${f} is harmless`, e.message); }
}
st = await status(db);
ok(Object.values(st).every(Boolean), 're-applying 0002–0008 leaves everything applied');
const extra = await db.exec(verify.split('-- Extra safety checks (read-only):')[1]);
const by = Object.fromEntries(extra.flatMap((x) => x.rows).map((r) => [r.check, r.value]));
ok(by['search_public_tournaments overloads (expect 1)'] === 1 || Number(by['search_public_tournaments overloads (expect 1)']) === 1, 'exactly one search_public_tournaments');
ok(by['anon can read access_password_hash (expect false)'] === false && by['anon can read owner_secret_hash (expect false)'] === false, 'anon cannot read password/owner-secret hash columns');
ok(['tournaments', 'events', 'tournament_members', 'tournament_audit_log', 'tournament_deletion_log'].every((t) => by['RLS enabled on ' + t] === true), 'RLS enabled on all five tables');

// partial project: only 0001..0003 → 0004..0007 fingerprints must be false (so you know what to apply)
db = await fresh();
for (const f of files.slice(0, 3)) await apply(db, f);
st = await status(db);
ok(st['0001'] && st['0003'] && !st['0004'] && !st['0005'] && !st['0006'] && !st['0007'] && !st['0008'], 'partial project (0001–0003): fingerprints correctly show 0004–0008 missing', JSON.stringify(st));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
