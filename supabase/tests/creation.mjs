// Create & Start All: the two production errors reproduced on a legacy-shaped database, the 0008 upgrade path
// (data preserved, idempotent), and the atomic / idempotent create_tournament_with_events() behaviour.
import fs from 'node:fs';
import { makeDb, makeUser } from './harness.mjs';

let pass = 0, fail = 0;
const ok = (c, l, d = '') => { c ? (pass++, console.log('  ✓', l)) : (fail++, console.log('  ✗ FAIL:', l, d)); };
const throwsMsg = async (p, re, l) => { try { await p; ok(false, l, '(did not throw)'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };
const mig8 = fs.readFileSync(new URL('../migrations/0008_atomic_tournament_creation.sql', import.meta.url), 'utf8');

const ev = (id, sport = 'badminton', type = 'mens_singles', extra = {}) =>
  ({ id, tournamentId: 'client-side-placeholder', sportId: sport, eventTypeKey: type, name: `${sport} ${type}`, status: 'active', players: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }], matches: [], ...extra });
const uuid = () => crypto.randomUUID();
const create = (db, u, { req = uuid(), name = 'Cup', loc = 'Rajkot', pub = false, events = [] } = {}) =>
  u.as(() => db.query(`select * from create_tournament_with_events($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
    [req, name, '', loc, null, null, pub, 'opPass1', 'ownerSecret1', JSON.stringify(events)]));
const count = async (db, t, w = '') => (await db.query(`select count(*)::int n from ${t} ${w}`)).rows[0].n;

// =====================================================================
console.log('\nLegacy database (project created before is_public; 0003 never applied) — reproducing the production errors');
{
  const db = await makeDb({ through: 7 });
  // Put the database into the user's reported shape.
  await db.exec(`alter table public.tournaments drop column is_public cascade;
                 grant select on public.tournaments to anon, authenticated;`);
  const owner = await makeUser(db);

  // Pre-existing data created through the OLD, multi-step client sequence.
  let A;
  await owner.as(async () => {
    A = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Legacy Cup', 'keep me', 'Surat', '2026-01-01', '2026-01-03', 'opPass1', 'sec1'])).rows[0];
    await db.query(`select create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_legacy1', A.id, 'badminton', 'mens_singles', "Men's Singles", JSON.stringify({ players: [{ name: 'Kept Player' }], matches: [{ id: 'm1', score: { games: [{ a: 21, b: 10 }] } }] })]);
  });

  await throwsMsg(db.query(`select is_public from tournaments`), /is_public/, 'ERROR 2 reproduced: column tournaments.is_public does not exist');

  // The retry that produced ERROR 1: a second create_tournament + the SAME event id again.
  let B;
  await owner.as(async () => {
    B = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Legacy Cup', '', 'Surat', null, null, 'opPass1', 'sec1'])).rows[0];
    await throwsMsg(db.query(`select create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_legacy1', B.id, 'badminton', 'mens_singles', 'x', '{}']),
      /events_pkey|duplicate key/i, 'ERROR 1 reproduced: retrying with the same event id → duplicate key … events_pkey');
  });

  const snap = async () => (await db.query(`
    select (select md5(string_agg(to_jsonb(t)::text, '|' order by t.id)) from (select id, code, name, description, location, start_date, end_date, status, access_password_hash, owner_secret_hash, created_by, created_at from tournaments) t) as t,
           (select md5(string_agg(to_jsonb(e)::text, '|' order by e.id)) from events e) as e,
           (select count(*)::int from tournament_members) as m, (select count(*)::int from tournament_audit_log) as a,
           (select count(*)::int from tournaments) as nt, (select count(*)::int from events) as ne`)).rows[0];
  const before = await snap();

  console.log('\nApplying 0008 on top of the existing data');
  await db.exec(mig8);
  const after = await snap();
  ok(JSON.stringify(before) === JSON.stringify(after), 'every pre-existing tournament / event / member / audit row is byte-identical after 0008 (hashes included)');
  ok(after.nt === 2 && after.ne === 1, 'no rows deleted or added (2 tournaments, 1 event)');
  const col = (await db.query(`select data_type, is_nullable, column_default from information_schema.columns where table_name='tournaments' and column_name='is_public'`)).rows[0];
  ok(col && col.data_type === 'boolean' && col.is_nullable === 'NO' && /false/.test(col.column_default), 'is_public exists as boolean NOT NULL DEFAULT false (same as 0001/0003)');
  ok((await count(db, 'tournaments', 'where is_public = false')) === 2 && (await count(db, 'tournaments', 'where is_public')) === 0, 'all existing tournaments are unlisted (private) — none became public');
  const kept = (await db.query(`select data from events where id='ev_legacy1'`)).rows[0].data;
  ok(kept.players[0].name === 'Kept Player' && kept.matches[0].score.games[0].a === 21, 'existing event payload (participants, scores) intact');

  await db.exec(mig8); await db.exec(mig8);
  ok(JSON.stringify(await snap()) === JSON.stringify(after), 're-running 0008 twice more changes nothing (idempotent)');

  const priv = async (role, col) => (await db.query(`select has_column_privilege($1,'public.tournaments',$2,'SELECT') p`, [role, col])).rows[0].p;
  ok(!(await priv('anon', 'access_password_hash')) && !(await priv('authenticated', 'owner_secret_hash')) && !(await priv('anon', 'created_by')) && !(await priv('anon', 'client_request_id')),
    'password hash, owner-secret hash, created_by and client_request_id are NOT selectable by API roles');
  ok((await priv('anon', 'is_public')) && (await priv('authenticated', 'name')), 'is_public and the public columns are selectable (app column list works)');

  const search = async (q) => (await db.query(`select name from search_public_tournaments($1)`, [q])).rows;
  ok((await search(null)).length === 0, 'discovery lists nothing yet (everything private)');
  await owner.as(() => db.query(`update tournaments set is_public = true where id=$1`, [A.id]));
  ok((await search('sur')).length === 1 && (await search('legacy')).length === 1, 'after the owner publishes one, discovery finds it by partial name and city; the other stays hidden');

  console.log('\nThe retries that failed before are now safe');
  await owner.as(async () => {
    await db.query(`select create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_legacy1', A.id, 'badminton', 'mens_singles', 'x', '{}']);
    ok((await count(db, 'events')) === 1 && (await db.query(`select data from events where id='ev_legacy1'`)).rows[0].data.players[0].name === 'Kept Player', 're-adding the same event to the same tournament is a no-op (existing data not overwritten)');
    await throwsMsg(db.query(`select create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_legacy1', B.id, 'badminton', 'mens_singles', 'x', '{}']),
      /Event id is already in use/, "adding that id to a DIFFERENT tournament is rejected with a clear message (primary key untouched)");
  });
  await db.close?.();
}

// =====================================================================
const db = await makeDb();
const u1 = await makeUser(db), u2 = await makeUser(db), anon = { as: async (fn) => { await db.exec(`set role authenticated; set app.uid = '';`); try { return await fn(); } finally { await db.exec(`reset role; set app.uid='';`); } } };

console.log('\ncreate_tournament_with_events: single and multiple events');
let t1;
{
  const r = (await create(db, u1, { name: 'One Event Cup', events: [ev('ev_single_1')] })).rows[0];
  t1 = r;
  ok(r.was_created === true && /^[A-Z]{3}-\d{4}-[A-Z0-9]{4}$/.test(r.tournament_code), 'single-event tournament created, code issued');
  const e = (await db.query(`select tournament_id, status, version, data from events where id='ev_single_1'`)).rows[0];
  ok(e.tournament_id === r.tournament_id && e.version === 1, 'event belongs to the new tournament (version 1)');
  ok(e.data.tournamentId === r.tournament_id && e.data.id === 'ev_single_1', "event payload's tournamentId/id are rewritten to the real values (the client could not know the tournament id yet)");
  ok(e.status === 'active', "events.status mirrors the started event ('active')");
  const m = (await db.query(`select role from tournament_members where tournament_id=$1 and user_id=$2`, [r.tournament_id, u1.id])).rows;
  ok(m.length === 1 && m[0].role === 'owner', 'creator is the OWNER (and the only member)');
  ok((await count(db, 'tournament_audit_log', `where tournament_id='${r.tournament_id}' and action='tournament_created'`)) === 1, 'creation is audit-logged');
}
{
  const evs = [ev('ev_m1'), ev('ev_m2', 'badminton', 'womens_singles'), ev('ev_m3', 'tennis', 'mens_singles'), ev('ev_m4', 'tableTennis', 'mens_singles', { status: 'setup' })];
  const r = (await create(db, u1, { name: 'Multi Cup', events: evs })).rows[0];
  const rows = (await db.query(`select id, tournament_id, sport_id, status from events where tournament_id=$1 order by id`, [r.tournament_id])).rows;
  ok(rows.length === 4 && rows.every((x) => x.tournament_id === r.tournament_id), 'four events across three sports, all attached to the correct tournament');
  ok(rows.find((x) => x.id === 'ev_m4').status === 'setup' && rows.find((x) => x.id === 'ev_m1').status === 'active', 'each event keeps its own status');
}

console.log('\nSequential creation / isolation');
{
  const a = (await create(db, u2, { name: 'Second User Cup', events: [ev('ev_s1'), ev('ev_s2', 'tennis', 'mens_singles')] })).rows[0];
  const b = (await create(db, u2, { name: 'Third Cup', events: [ev('ev_s3')] })).rows[0];
  ok(a.tournament_id !== b.tournament_id && a.tournament_code !== b.tournament_code, 'two tournaments created back-to-back get distinct ids and codes');
  ok((await count(db, 'events', `where tournament_id='${a.tournament_id}'`)) === 2 && (await count(db, 'events', `where tournament_id='${b.tournament_id}'`)) === 1, 'each keeps only its own events');
  ok((await count(db, 'events', `where tournament_id='${t1.tournament_id}'`)) === 1, "the first user's earlier tournament is untouched");
  const mine = await u2.as(async () => (await db.query(`select tournament_id from tournament_members where user_id=$1`, [u2.id])).rows.length);
  ok(mine === 2, 'membership rows are per creator (second user owns exactly their two)');
}

console.log('\nIdempotent retry (same request id)');
{
  const req = uuid();
  const events = [ev('ev_r1'), ev('ev_r2', 'tennis', 'mens_singles')];
  const first = (await create(db, u1, { req, name: 'Retry Cup', events })).rows[0];
  const nT = await count(db, 'tournaments'), nE = await count(db, 'events'), nM = await count(db, 'tournament_members'), nA = await count(db, 'tournament_audit_log');
  const again = (await create(db, u1, { req, name: 'Retry Cup', events })).rows[0];
  ok(again.was_created === false && again.tournament_id === first.tournament_id && again.tournament_code === first.tournament_code, 'same request id returns the SAME tournament and code (was_created = false)');
  ok((await count(db, 'tournaments')) === nT && (await count(db, 'events')) === nE && (await count(db, 'tournament_members')) === nM && (await count(db, 'tournament_audit_log')) === nA, 'retry adds no tournament, event, member or audit rows');
  const changed = (await create(db, u1, { req, name: 'Retry Cup', events: [ev('ev_other')] })).rows[0];
  ok(changed.tournament_id === first.tournament_id && (await count(db, 'events', `where id='ev_other'`)) === 0, 'a retry carrying a different payload still changes nothing');
  const hashBefore = (await db.query(`select owner_secret_hash h from tournaments where id=$1`, [first.tournament_id])).rows[0].h;
  await create(db, u1, { req, name: 'Retry Cup', events });
  ok((await db.query(`select owner_secret_hash h from tournaments where id=$1`, [first.tournament_id])).rows[0].h === hashBefore, 'a retry never re-hashes or replaces the owner secret / password');
}

console.log('\nDuplicate event ids');
{
  const nT = await count(db, 'tournaments'), nE = await count(db, 'events');
  await throwsMsg(create(db, u1, { name: 'Clash', events: [ev('ev_single_1')] }), /already in use by another tournament/, 'an event id owned by another tournament is rejected with a clear message');
  ok((await count(db, 'tournaments')) === nT && (await count(db, 'events')) === nE, '…and the whole attempt rolled back (no orphan tournament, no partial events)');
  await throwsMsg(create(db, u1, { name: 'Twice', events: [ev('ev_dup'), ev('ev_dup', 'tennis', 'mens_singles')] }), /appears twice/, 'the same id twice inside one request is rejected');
  ok((await count(db, 'tournaments')) === nT && (await count(db, 'events', `where id='ev_dup'`)) === 0, '…also fully rolled back');
}

console.log('\nFailed creation leaves nothing behind; the corrected retry succeeds with the same request id');
{
  const req = uuid();
  const nT = await count(db, 'tournaments'), nE = await count(db, 'events'), nM = await count(db, 'tournament_members'), nA = await count(db, 'tournament_audit_log');
  const bad = [ev('ev_f1'), ev('ev_f2', 'tennis', 'mens_singles', { name: '' })]; // second event is invalid → AFTER the first was inserted
  await throwsMsg(create(db, u1, { req, name: 'Fails Midway', events: bad }), /missing its sport, type or name/, 'an invalid event aborts creation');
  ok((await count(db, 'tournaments')) === nT && (await count(db, 'events')) === nE && (await count(db, 'tournament_members')) === nM && (await count(db, 'tournament_audit_log')) === nA,
    'no tournament, event, membership or audit row survives the failure (single transaction)');
  const good = (await create(db, u1, { req, name: 'Fails Midway', events: [ev('ev_f1'), ev('ev_f2', 'tennis', 'mens_singles')] })).rows[0];
  ok(good.was_created === true && (await count(db, 'events', `where tournament_id='${good.tournament_id}'`)) === 2, 'retry with the SAME request id after a rolled-back failure creates it cleanly (the same ev_f1 id is free again)');
  await throwsMsg(create(db, u1, { name: 'Bad pw', events: [] }).then(() => u1.as(() => db.query(`select * from create_tournament_with_events($1,'x','','',null,null,false,'ab','s','[]'::jsonb)`, [uuid()]))), /at least 4 characters/, 'password rule still enforced');
  await throwsMsg(u1.as(() => db.query(`select * from create_tournament_with_events($1,'x','','',null,null,false,'okpass','s','{}'::jsonb)`, [uuid()])), /must be a list/, 'events payload must be an array');
  await throwsMsg(u1.as(() => db.query(`select * from create_tournament_with_events(null,'x','','',null,null,false,'okpass','s','[]'::jsonb)`)), /request id is required/, 'request id is required');
}

console.log('\nPublic and private tournaments');
{
  const pub = (await create(db, u1, { name: 'Public Rajkot Open', loc: 'Rajkot', pub: true, events: [ev('ev_pub1')] })).rows[0];
  const prv = (await create(db, u1, { name: 'Private Rajkot Club', loc: 'Rajkot', pub: false, events: [ev('ev_prv1')] })).rows[0];
  const names = (await db.query(`select name from search_public_tournaments($1)`, ['rajkot'])).rows.map((r) => r.name);
  ok(names.includes('Public Rajkot Open') && !names.includes('Private Rajkot Club'), 'is_public=true is discoverable by city; is_public=false (the default) is never listed');
  ok((await db.query(`select is_public from tournaments where id=$1`, [prv.tournament_id])).rows[0].is_public === false, 'default visibility is private');
  const dflt = await u1.as(() => db.query(`select * from create_tournament_with_events($1,'No flag','','',null,null,null,'okpass','s','[]'::jsonb)`, [uuid()]));
  ok((await db.query(`select is_public from tournaments where id=$1`, [dflt.rows[0].tournament_id])).rows[0].is_public === false, 'a null flag is stored as private');
}

console.log('\nAuthorization');
{
  await throwsMsg(anon.as(() => db.query(`select * from create_tournament_with_events($1,'x','','',null,null,false,'okpass','s','[]'::jsonb)`, [uuid()])), /Sign-in required/, 'a caller with no session is rejected');
  const nT = await count(db, 'tournaments');
  // The anon API role cannot call it at all (execute revoked).
  await db.exec(`set role anon; set app.uid = '${u1.id}';`);
  await throwsMsg(db.query(`select * from create_tournament_with_events($1,'x','','',null,null,false,'okpass','s','[]'::jsonb)`, [uuid()]), /permission denied/i, 'the anon database role has no EXECUTE on it');
  await db.exec(`reset role; set app.uid='';`);
  ok((await count(db, 'tournaments')) === nT, 'nothing created by the rejected calls');

  // another user's request id is theirs alone: it neither leaks nor collides
  const req = uuid();
  const a = (await create(db, u1, { req, name: 'U1 private', events: [ev('ev_auth_1')] })).rows[0];
  const b = (await create(db, u2, { req, name: 'U2 own', events: [ev('ev_auth_2')] })).rows[0];
  ok(a.tournament_id !== b.tournament_id && b.was_created === true, 'the same request id from a DIFFERENT user creates their own tournament — it never returns the first user\'s');
  const asU2 = await u2.as(() => db.query(`select 1 from tournament_members where tournament_id=$1 and user_id=$2`, [a.tournament_id, u2.id]));
  ok(asU2.rows.length === 0, 'the second user gained no membership in the first user\'s tournament');
  await throwsMsg(u2.as(() => db.query(`select create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_hijack', a.tournament_id, 'badminton', 'mens_singles', 'x', '{}'])), /Only the owner/, "a non-owner still cannot add events to someone else's tournament (create_event authorization unchanged)");
  await throwsMsg(u2.as(() => db.query(`insert into events (id, tournament_id, sport_id, event_type_key, name, data) values ('ev_raw', $1, 'badminton', 'x', 'x', '{}')`, [b.tournament_id])), /permission denied|row-level/i, 'raw INSERT into events is still denied (0006 unchanged)');
  const secret = await u1.as(async () => { try { await db.query(`select owner_secret_hash from tournaments limit 1`); return 'readable'; } catch { return 'denied'; } });
  ok(secret === 'denied', 'API roles still cannot read owner_secret_hash');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
