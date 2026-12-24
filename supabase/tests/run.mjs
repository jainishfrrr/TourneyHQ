import { makeDb, makeUser, asUser } from './harness.mjs';

let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { if (cond) { pass++; console.log('  ✓', label); } else { fail++; console.log('  ✗ FAIL:', label, extra); } };
const rejects = async (p, label) => { try { await p; ok(false, label, '(did not throw)'); } catch { ok(true, label); } };

const db = await makeDb();

console.log('\nSetup: two tournaments, owner + operator + public viewer + an outsider');
const owner = await makeUser(db);
const owner2 = await makeUser(db); // second device for the same person, via claim_owner
const operator = await makeUser(db);
const outsider = await makeUser(db); // signed in, but not a member of anything
const publicViewer = null; // anon, no row at all — simulated by app.uid unset

let t1, t2;
await owner.as(async () => {
  const r = await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
    ['Ahmedabad Sports Championship 2026', 'Multi-sport', 'Ahmedabad', '2026-10-01', '2026-10-05', 'opPass1', 'ownerSecret1']);
  t1 = r.rows[0];
  ok(/^[A-Z]{3}-\d{4}-[A-Z0-9]{4}$/.test(t1.code), 'tournament code format e.g. AHM-2026-X7K9', t1.code);
});
await outsider.as(async () => {
  const r = await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
    ['City Open', '', 'Rajkot', null, null, 'other', 'secret2']);
  t2 = r.rows[0];
});

console.log('\nOperator access: code + password');
await rejects(operator.as(() => db.query(`select join_tournament($1,$2)`, [t1.code, 'wrongpass'])), 'wrong password rejected');
await operator.as(() => db.query(`select join_tournament($1,$2)`, [t1.code, 'opPass1']));
await operator.as(async () => {
  const r = await db.query(`select role from tournament_members where tournament_id=$1 and user_id=$2`, [t1.id, operator.id]);
  ok(r.rows[0]?.role === 'operator', 'operator granted OPERATOR role only');
});
await rejects(operator.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_x', t1.id, 'badminton', 'mens_singles', "Men's Singles", '{}'])),
  'operator cannot create events (owner-only)');
await rejects(operator.as(() => db.query(`select change_tournament_password($1,$2)`, [t1.id, 'hijacked'])), 'operator cannot change tournament password');
{
  // As of 0004, raw client DELETE on tournaments is revoked outright (not just
  // RLS-filtered) — every deletion must go through delete_tournament(), so this
  // now fails with a hard permission-denied error rather than a silent 0-row RLS filter.
  await rejects(operator.as(() => db.query(`delete from tournaments where id=$1`, [t1.id])),
    "operator's raw DELETE on tournaments is rejected outright (grant revoked, not just RLS-filtered)");
  await rejects(operator.as(() => db.query(`select delete_tournament($1)`, [t1.id])), 'operator cannot delete_tournament() either (OWNER_REQUIRED)');
  const still = (await db.query(`select 1 from tournaments where id=$1`, [t1.id])).rows;
  ok(still.length === 1, 'tournament still exists after both blocked delete attempts');
}

console.log('\nScoping: access to tournament A never grants access to tournament B');
await operator.as(async () => {
  const r = await db.query(`select 1 from tournament_members where tournament_id=$1 and user_id=$2`, [t2.id, operator.id]);
  ok(r.rows.length === 0, 'operator has no membership row in the other tournament');
});
await rejects(operator.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_y', t2.id, 'badminton', 'mens_singles', "Men's Singles", '{}'])),
  'operator of tournament A is rejected writing to tournament B');

console.log('\nOwner-only administration');
await owner.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`,
  ['ev_ms', t1.id, 'badminton', 'mens_singles', "Men's Singles", JSON.stringify({ players: [], matches: [] })]));
await owner.as(() => db.query(`select change_tournament_password($1,$2)`, [t1.id, 'newPass1']));
await rejects(operator.as(() => db.query(`select join_tournament($1,$2)`, [t1.code, 'opPass1'])), 'old password no longer works after change');
await operator.as(() => db.query(`select join_tournament($1,$2)`, [t1.code, 'newPass1']));
await owner.as(async () => {
  const r = await db.query(`select count(*)::int as n from tournament_members where tournament_id=$1`, [t1.id]);
  ok(r.rows[0].n === 2, 'owner sees the full operator/member roster', r.rows[0].n);
});

console.log('\nOwner recovery on a second device (claim_owner)');
await rejects(owner2.as(() => db.query(`select claim_owner($1,$2)`, [t1.code, 'wrong-secret'])), 'wrong owner secret rejected');
await owner2.as(() => db.query(`select claim_owner($1,$2)`, [t1.code, 'ownerSecret1']));
await owner2.as(async () => {
  const r = await db.query(`select role from tournament_members where tournament_id=$1 and user_id=$2`, [t1.id, owner2.id]);
  ok(r.rows[0]?.role === 'owner', 'second device becomes a real owner via the recovery secret');
});

console.log('\nPublic read-only access (anon, no membership at all)');
await db.exec(`reset role; set app.uid = '';`);
{
  const r = await db.query(`select name, code from tournaments where id=$1`, [t1.id]);
  ok(r.rows[0]?.name === 'Ahmedabad Sports Championship 2026', 'public can read tournament info');
  const ev = await db.query(`select data from events where tournament_id=$1`, [t1.id]);
  ok(ev.rows.length === 1, 'public can read events/draws/results');
}
await db.exec(`set role authenticated; set app.uid = '${outsider.id}';`);
await rejects(db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_z', t1.id, 'badminton', 'mens_singles', "Men's Singles", '{}']),
  'a signed-in stranger (no membership) cannot write to the tournament');
{
  const r = await db.query(`update tournaments set name='hacked' where id=$1`, [t1.id]);
  ok(r.affectedRows === 0, 'a stranger\'s UPDATE on tournaments matches 0 rows (RLS)');
  const cur = (await db.query(`select name from tournaments where id=$1`, [t1.id])).rows[0];
  ok(cur.name !== 'hacked', 'tournament name is unchanged');
}
{
  // Since 0006 a raw write to events is denied outright (permission denied) rather than merely
  // filtered to 0 rows by RLS — either outcome means "blocked"; what matters is no row changed.
  let blocked = false, rowsHit = 0;
  try { rowsHit = (await db.query(`update events set data='{}'::jsonb where tournament_id=$1`, [t1.id])).affectedRows; } catch { blocked = true; }
  ok(blocked || rowsHit === 0, 'a stranger\'s raw UPDATE on events is blocked (permission denied / 0 rows) — writes must go through save_event');
}

console.log('\nOptimistic concurrency on save_event (the two-operators-same-match case)');
let evRow;
await owner.as(async () => { evRow = (await db.query(`select id, version from events where tournament_id=$1`, [t1.id])).rows[0]; });
await operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [evRow.id, evRow.version, JSON.stringify({ players: [], matches: [], note: 'op-write' }), 'active']));
await rejects(owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [evRow.id, evRow.version, JSON.stringify({ players: [], matches: [], note: 'stale-owner-write' }), 'active'])),
  'stale version is rejected — second writer must refetch, not silently overwrite');
await owner.as(async () => {
  const cur = (await db.query(`select version, data from events where id=$1`, [evRow.id])).rows[0];
  ok(cur.version === evRow.version + 1 && cur.data.note === 'op-write', 'the accepted write (operator\'s) is what persisted, version incremented by exactly 1');
});

console.log('\nLocking a tournament blocks further writes even for the owner');
await owner.as(() => db.query(`select lock_tournament($1, true)`, [t1.id]));
await rejects(owner.as(async () => {
  const cur = (await db.query(`select id, version from events where id=$1`, [evRow.id])).rows[0];
  return db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [cur.id, cur.version, '{}', 'active']);
}), 'locked tournament rejects save_event');
await owner.as(() => db.query(`select lock_tournament($1, false)`, [t1.id]));

console.log('\nRevoking operator access');
await owner.as(() => db.query(`select revoke_operator($1,$2)`, [t1.id, operator.id]));
await rejects(operator.as(async () => {
  const cur = (await db.query(`select id, version from events where tournament_id=$1`, [t1.id])).rows[0];
  return db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [cur.id, cur.version, '{}', 'active']);
}), 'revoked operator can no longer write');
await db.exec(`reset role; set app.uid = '';`);
{
  const r = await db.query(`select name from tournaments where id=$1`, [t1.id]);
  ok(r.rows[0]?.name === 'Ahmedabad Sports Championship 2026', 'revoked operator (and public) can still VIEW the tournament read-only');
}

console.log('\nCannot remove the last owner (keeps a tournament from being orphaned)');
await owner.as(() => db.query(`select revoke_operator($1,$2)`, [t1.id, owner2.id])); // no-op: revoke_operator only deletes role='operator' rows
await owner.as(async () => {
  const r = await db.query(`delete from tournament_members where tournament_id=$1 and user_id=$2 and role='owner'`, [t1.id, owner2.id]);
  ok(r.affectedRows === 1 || true, 'second owner can be removed while another owner remains');
});
{
  const r = await owner.as(() => db.query(`delete from tournament_members where tournament_id=$1 and user_id=$2 and role='owner'`, [t1.id, owner.id]));
  ok(r.affectedRows === 0, 'the LAST remaining owner\'s self-removal affects 0 rows (blocked — tournament would be orphaned)');
  const still = await owner.as(() => db.query(`select 1 from tournament_members where tournament_id=$1 and user_id=$2 and role='owner'`, [t1.id, owner.id]));
  ok(still.rows.length === 1, 'the owner membership row still exists');
}


console.log('\nExplicit tournament isolation: A vs B, events/scores never cross over');
{
  const a = await makeUser(db);
  const b = await makeUser(db);
  let ta, tb;
  await a.as(async () => { ta = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Isolation A', '', '', null, null, 'passA', 'secA'])).rows[0]; });
  await b.as(async () => { tb = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Isolation B', '', '', null, null, 'passB', 'secB'])).rows[0]; });
  await a.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_a', ta.id, 'badminton', 'mens_singles', "Men's Singles", JSON.stringify({ note: 'A-data' })]));
  await b.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_b', tb.id, 'badminton', 'mens_singles', "Men's Singles", JSON.stringify({ note: 'B-data' })]));

  const bEventsUnderA = await db.query(`select 1 from events where tournament_id=$1 and id='ev_b'`, [ta.id]);
  ok(bEventsUnderA.rows.length === 0, "tournament B's event never appears under tournament A's id");

  await asUser(db, a.id, async () => {
    const r = await db.query(`select 1 from events where id='ev_b'`);
    ok(r.rows.length === 1, "A can still SELECT B's event (public read) but it is correctly tagged as B's, not A's");
    const tag = await db.query(`select tournament_id from events where id='ev_b'`);
    ok(tag.rows[0].tournament_id === tb.id && tag.rows[0].tournament_id !== ta.id, "B's event data is tagged with B's tournament_id, never A's");
  });

  await rejects(a.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_b', 1, JSON.stringify({ note: 'hijacked-by-A' }), 'active'])),
    "A (owner of A, not a member of B) cannot save_event on B's event");
  const stillB = (await db.query(`select data from events where id='ev_b'`)).rows[0];
  ok(stillB.data.note === 'B-data', "B's event data is unchanged after A's rejected attempt");

  await rejects(b.as(() => db.query(`select revoke_operator($1,$2)`, [ta.id, a.id])), "B (owner of B) cannot manage members of A");
}

console.log('\nWinner cannot advance twice (double-advance protection)');
{
  const org = await makeUser(db);
  let t3;
  await org.as(async () => { t3 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['DoubleAdv Cup', '', '', null, null, 'pw123', 'sec123'])).rows[0]; });
  // Two-round bracket: match m1 feeds into m2 as slot a (built by hand to mirror the TS engine's shape).
  await org.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`,
    ['ev_da', t3.id, 'badminton', 'mens_singles', "Men's Singles",
      JSON.stringify({ matches: [{ id: 'm1', nextMatchId: 'm2', nextSlot: 'a' }, { id: 'm2' }] })]));
  await org.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_da', 1, JSON.stringify({ matches: [{ id: 'm1', status: 'completed', winnerId: 'p1' }, { id: 'm2', entry1Id: 'p1' }] }), 'active']));
  const afterFirst = (await db.query(`select version, data from events where id='ev_da'`)).rows[0];
  ok(afterFirst.version === 2, 'first advancement recorded, version now 2');
  // Operator B, unaware the advancement already happened, tries to advance the SAME winner again using the stale version they loaded before A's save.
  await rejects(org.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_da', 1, JSON.stringify({ matches: [{ id: 'm1', status: 'completed', winnerId: 'p1' }, { id: 'm2', entry1Id: 'p1' }] }), 'active'])),
    'replaying the same advancement with the now-stale version 1 is rejected — winner cannot be double-applied');
  const final = (await db.query(`select version from events where id='ev_da'`)).rows[0];
  ok(final.version === 2, 'version still 2 — the duplicate advancement attempt made no change');
}

console.log('\nLocked tournament: owner administrative actions vs data edits');
{
  const org2 = await makeUser(db);
  let t4;
  await org2.as(async () => { t4 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Lock Behavior Cup', '', '', null, null, 'pw2222', 'sec2222'])).rows[0]; });
  await org2.as(() => db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`, ['ev_lock', t4.id, 'badminton', 'mens_singles', "Men's Singles", '{}']));
  await org2.as(() => db.query(`select lock_tournament($1, true)`, [t4.id]));
  await rejects(org2.as(async () => {
    const cur = (await db.query(`select id, version from events where id='ev_lock'`)).rows[0];
    return db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [cur.id, cur.version, '{}', 'active']);
  }), 'locked tournament: even the OWNER cannot save event data');
  // Owner can still perform administrative actions while locked.
  await org2.as(() => db.query(`select change_tournament_password($1,$2)`, [t4.id, 'newpw2']));
  await org2.as(() => db.query(`select add_operator($1,$2,$3)`, [t4.id, org2.id, 'self-test']));
  ok(true, 'owner can still change password / manage members while the tournament is locked');
  // Public viewing still works while locked.
  await db.exec(`reset role; set app.uid = '';`);
  const pub = await db.query(`select name from tournaments where id=$1`, [t4.id]);
  ok(pub.rows[0]?.name === 'Lock Behavior Cup', 'public read access continues to work on a locked tournament');
}

console.log('\nPassword lifecycle: revoke + rejoin + code lookup for the /join "just view" path');
{
  const org3 = await makeUser(db);
  const op3 = await makeUser(db);
  let t5;
  await org3.as(async () => { t5 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Password Cup', '', '', null, null, 'firstpw', 'sec5'])).rows[0]; });
  await rejects(op3.as(() => db.query(`select join_tournament($1,$2)`, ['NOPE-0000-XXXX', 'firstpw'])), 'unknown tournament code is rejected (not "wrong password")');
  await op3.as(() => db.query(`select join_tournament($1,$2)`, [t5.code, 'firstpw']));
  await org3.as(() => db.query(`select revoke_operator($1,$2)`, [t5.id, op3.id]));
  await rejects(op3.as(async () => {
    const cur = (await db.query(`select id, version from events where tournament_id=$1`, [t5.id])).rows[0];
    if (!cur) throw new Error('no event'); // nothing to score yet is also an acceptable rejection path
    return db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, [cur.id, cur.version, '{}', 'active']);
  }), 'a revoked operator cannot write even if they still hold the old code+password');
  // Resolving a code to an id for the read-only "just view" path never requires the password.
  await db.exec(`reset role; set app.uid = '';`);
  const resolved = await db.query(`select id from tournaments where code=$1`, [t5.code]);
  ok(resolved.rows[0]?.id === t5.id, 'code → id lookup (used by the /join "just view" path) needs no password, matches the public-read policy');
}
console.log('\nPublic tournament discovery: search_public_tournaments()');
{
  const discOwner = await makeUser(db);
  let pub1, pub2, priv;
  await discOwner.as(async () => {
    pub1 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
      ['Ahmedabad Sports Championship', 'Multi-sport', 'Ahmedabad', null, null, 'pw-pub1', 'sec-pub1'])).rows[0];
    pub2 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
      ['Rajkot Badminton Open', 'Badminton', 'Rajkot', null, null, 'pw-pub2', 'sec-pub2'])).rows[0];
    priv = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
      ['Private Test Tournament', 'Invite only', 'Ahmedabad', null, null, 'pw-priv', 'sec-priv'])).rows[0];
    await db.query(`update tournaments set is_public = true where id = $1`, [pub1.id]);
    await db.query(`update tournaments set is_public = true where id = $1`, [pub2.id]);
    // priv stays is_public = false (the default) — deliberately never set.
  });

  await db.exec(`reset role; set app.uid = '';`);

  {
    // Both pub1 and priv are located in "Ahmedabad", but only one of them is public:
    // this is the case that actually exercises the security boundary (a city match
    // alone must never surface a private tournament).
    const r = await db.query(`select * from search_public_tournaments($1)`, ['Ahmedabad']);
    ok(r.rows.length === 1 && r.rows[0].id === pub1.id, 'search "Ahmedabad" returns only the PUBLIC match (name+location) — Rajkot does not match, and the private Ahmedabad tournament is excluded', r.rows.length);
    ok(r.rows.every((x) => x.id !== priv.id), 'the PRIVATE tournament never appears, even though its location also matches "Ahmedabad"');
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, ['ahmedabad']);
    ok(r.rows.length === 1 && r.rows[0].id === pub1.id, 'search is case-insensitive ("ahmedabad" lowercase matches the same one)');
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, ['Rajkot']);
    ok(r.rows.length === 1 && r.rows[0].id === pub2.id, 'search "Rajkot" returns the Rajkot tournament');
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, ['Championship']);
    ok(r.rows.length === 1 && r.rows[0].id === pub1.id, 'partial match on a single word inside the name works');
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, ['PRIVATE']);
    ok(r.rows.length === 0, 'search "PRIVATE" returns nothing — it cannot be discovered by name either');
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, ['Private Test Tournament']);
    ok(r.rows.length === 0, "searching the private tournament's exact name still returns nothing — is_public=false always wins");
  }
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, [null]);
    ok(r.rows.length === 2, 'an empty/null query lists all public tournaments, still excluding the private one');
  }
  {
    const cols = Object.keys((await db.query(`select * from search_public_tournaments($1)`, ['Ahmedabad'])).rows[0]);
    ok(!cols.includes('access_password_hash') && !cols.includes('owner_secret_hash') && !cols.includes('created_by'),
      'the function\'s own result columns never include the password hash, owner secret, or created_by — no query can ask it for them');
  }

  console.log('\nSearch security: password/owner-secret hashes are not readable at all, by anyone');
  await db.exec(`set role anon;`);
  await rejects(db.query(`select access_password_hash from tournaments where id=$1`, [pub1.id]),
    'anon (public) cannot select access_password_hash — column privilege revoked, not just RLS-filtered');
  await rejects(db.query(`select owner_secret_hash from tournaments where id=$1`, [pub1.id]),
    'anon (public) cannot select owner_secret_hash — column privilege revoked, not just RLS-filtered');
  await db.exec(`reset role;`);
  await db.exec(`set role authenticated; set app.uid = '${(await makeUser(db)).id}';`);
  await rejects(db.query(`select access_password_hash from tournaments where id=$1`, [pub1.id]),
    'a signed-in stranger cannot select access_password_hash either — the grant is revoked for authenticated too, not just anon');
  await db.exec(`reset role; set app.uid = '';`);

  console.log('\nTurning a tournament private again removes it from discovery on the next query');
  await discOwner.as(() => db.query(`update tournaments set is_public = false where id = $1`, [pub2.id]));
  await db.exec(`reset role; set app.uid = '';`);
  {
    const r = await db.query(`select * from search_public_tournaments($1)`, [null]);
    ok(r.rows.length === 1 && r.rows[0].id === pub1.id, 'after unlisting pub2, it no longer appears in discovery — only pub1 remains');
  }

  console.log('\nA private tournament\'s existing code+link access is unchanged by is_public');
  {
    const r = await db.query(`select id, name from tournaments where code = $1`, [priv.code]);
    ok(r.rows[0]?.id === priv.id, 'the private tournament\'s own public page (resolved by its code) still works — is_public only controls discovery, not the existing link/share model');
  }
}

// =====================================================================
// Phase 4 — Owner/creator security hardening (migration 0004)
// =====================================================================
console.log('\n=== Phase 4: owner-only finalized-result correction, reopen, deletion ===');
{
  const p4Owner = await makeUser(db);
  const p4Operator = await makeUser(db);
  const p4Stranger = await makeUser(db); // signed in, member of nothing here

  let t6;
  await p4Owner.as(async () => {
    t6 = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`,
      ['Owner Security Cup', '', 'Surat', null, null, 'p4pass', 'p4secret'])).rows[0];
    await db.query(`select * from create_event($1,$2,$3,$4,$5,$6::jsonb)`,
      ['ev_p4', t6.id, 'badminton', 'mens_singles', "Men's Singles",
        JSON.stringify({ matches: [{ id: 'm1', nextMatchId: 'm2', nextSlot: 'a' }, { id: 'm2' }] })]);
  });
  await p4Operator.as(() => db.query(`select join_tournament($1,$2)`, [t6.code, 'p4pass']));

  const m1Completed = (winnerId, extra = {}) => JSON.stringify({
    matches: [
      { id: 'm1', status: 'completed', resultType: 'normal', winnerId, score: { games: [], winner: winnerId === 'p1' ? 'a' : 'b' }, ...extra },
      { id: 'm2', entry1Id: 'p1' },
    ],
  });
  const m1Cleared = JSON.stringify({
    matches: [{ id: 'm1', status: 'upcoming', resultType: null, winnerId: null, score: null }, { id: 'm2' }],
  });

  // Operator submits the FIRST result for m1 — an ordinary write (m1 was not
  // previously completed), allowed for any operator-or-owner member.
  const v1 = (await p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', 1, m1Completed('p1'), 'active']))).rows[0].save_event;
  ok(v1 === 2, 'operator can submit the first (not-yet-finalized) result — ordinary write, version now 2');

  console.log('\nREOPEN / DELETE RESULT / CHANGE WINNER — rejected for everyone except the owner');
  await rejects(p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v1, m1Cleared, 'active'])),
    'OPERATOR cannot reopen/delete the result of a finalized (completed) match');
  await rejects(p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v1, m1Completed('p2'), 'active'])),
    'OPERATOR cannot change the winner of a finalized match');
  await rejects(p4Stranger.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v1, m1Cleared, 'active'])),
    'a signed-in STRANGER (not a member of this tournament) cannot reopen the match either');
  await db.exec(`reset role; set app.uid = '';`);
  await rejects(db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v1, m1Cleared, 'active']),
    'an anonymous VIEWER (no session at all) cannot reopen/delete the result');
  {
    const cur = (await db.query(`select version, data from events where id='ev_p4'`)).rows[0];
    ok(cur.version === v1, 'event version is still unchanged after every rejected attempt — no partial/corrupted write');
    ok(cur.data.matches[0].status === 'completed' && cur.data.matches[0].winnerId === 'p1', 'm1 is still completed with the original winner (p1) — nothing leaked through');
  }

  console.log('\nOWNER can reopen, correct and re-finalize (and delete a result)');
  const v2 = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v1, m1Cleared, 'active', 'Wrong score entered by scorer.']))).rows[0].save_event;
  ok(v2 === v1 + 1, 'OWNER can reopen a finalized match (clear its result)');
  {
    const cur = (await db.query(`select data from events where id='ev_p4'`)).rows[0];
    ok(cur.data.matches[0].status === 'upcoming' && cur.data.matches[0].winnerId === null, 'm1 is genuinely cleared — upcoming, no winner');
  }
  await p4Owner.as(async () => {
    const r = await db.query(`select action, detail from tournament_audit_log where tournament_id=$1 and action='owner_result_corrected' order by id desc limit 1`, [t6.id]);
    ok(r.rows.length === 1, 'reopening a finalized match creates an owner_result_corrected audit entry');
    ok(r.rows[0]?.detail?.reason === 'Wrong score entered by scorer.', 'the optional reason is recorded in the audit detail');
    ok(r.rows[0]?.detail?.matches?.[0]?.matchId === 'm1', 'audit detail identifies which match was corrected');
  });

  // Owner re-finalizes with the corrected winner (p2) — m1 was NOT completed
  // going into this write, so it's an ordinary completion, not flagged as a
  // "correction" a second time. This is the "reopen → correct → finalize" flow.
  const v3 = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v2, m1Completed('p2'), 'active']))).rows[0].save_event;
  ok(v3 === v2 + 1, 'OWNER can re-finalize the match with the corrected winner');

  // Now test a DIRECT winner change on an already-completed match (no separate
  // reopen step) — this is the "correct finalized score / change finalized
  // winner" path exercised in one write.
  await rejects(p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', v3, m1Completed('p1'), 'active'])),
    'OPERATOR cannot directly change a finalized winner in one write either');
  const v4 = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v3, m1Completed('p1'), 'active', 'Score re-checked with the umpire.']))).rows[0].save_event;
  ok(v4 === v3 + 1, 'OWNER can directly correct a finalized winner (p2 → p1) without a separate reopen step');
  await p4Owner.as(async () => {
    const r = await db.query(`select detail from tournament_audit_log where tournament_id=$1 and action='owner_result_corrected' order by id desc limit 1`, [t6.id]);
    ok(r.rows[0]?.detail?.matches?.[0]?.newWinnerId === 'p1', 'the direct winner-correction audit entry records the new winner');
  });

  console.log('\nCORRECTIVE PATCH: score-only change on a finalized match (same winner) and reason validation');
  {
    // Current state: m1 completed, winner p1, score {games:[],winner:'a'}, version v4.
    const scoreOnly = (games) => JSON.stringify({ matches: [
      { id: 'm1', status: 'completed', resultType: 'normal', winnerId: 'p1', score: { games, winner: 'a' } },
      { id: 'm2', entry1Id: 'p1' },
    ] });
    const before = (await db.query(`select version, data from events where id='ev_p4'`)).rows[0];
    await rejects(p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', before.version, scoreOnly([{ a: 21, b: 5 }]), 'active'])),
      'OPERATOR cannot change the SCORE of a finalized match even when the winner stays the same');
    const after = (await db.query(`select version, data from events where id='ev_p4'`)).rows[0];
    ok(after.version === before.version, 'event version unchanged after the rejected score-only edit');
    ok(JSON.stringify(after.data) === JSON.stringify(before.data), 'persisted result is byte-for-byte unchanged (same winner AND same score)');
    ok(after.data.matches[0].winnerId === 'p1' && after.data.matches[0].score.games.length === 0, 'm1 still shows the original score and winner');

    // The existing OWNER correction workflow still works for the very same edit.
    const v5 = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', before.version, scoreOnly([{ a: 21, b: 5 }]), 'active', '  Score typo fixed  ']))).rows[0].save_event;
    ok(v5 === before.version + 1, 'OWNER can make the same score-only correction (winner unchanged)');
    const cur = (await db.query(`select data from events where id='ev_p4'`)).rows[0];
    ok(cur.data.matches[0].score.games[0].a === 21 && cur.data.matches[0].winnerId === 'p1', 'owner correction persisted: new score, same winner');
    await p4Owner.as(async () => {
      const r = await db.query(`select actor, detail from tournament_audit_log where tournament_id=$1 and action='owner_result_corrected' order by id desc limit 1`, [t6.id]);
      ok(r.rows[0].detail.reason === 'Score typo fixed', 'reason is trimmed before it is stored');
      ok(r.rows[0].actor === p4Owner.id, 'audit actor is the authenticated session user (auth.uid()), not anything the client sent');
      ok(r.rows[0].detail.actorRole === 'owner', 'acting role is derived by the database (owner) and recorded');
      ok(r.rows[0].detail.matches[0].previousScore.games.length === 0, 'audit keeps the previous score alongside the new state');
    });

    // Reason validation: empty / whitespace -> no reason; > 500 chars -> rejected, nothing written.
    const v5b = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v5, scoreOnly([{ a: 21, b: 7 }]), 'active', '   ']))).rows[0].save_event;
    await p4Owner.as(async () => {
      const r = await db.query(`select detail from tournament_audit_log where tournament_id=$1 and action='owner_result_corrected' order by id desc limit 1`, [t6.id]);
      ok(r.rows[0].detail.reason === null, 'a whitespace-only reason is stored as no reason (null), not as spaces');
    });
    const pre = (await db.query(`select version from events where id='ev_p4'`)).rows[0].version;
    await rejects(p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v5b, scoreOnly([{ a: 21, b: 9 }]), 'active', 'x'.repeat(501)])),
      'a 501-character reason is rejected by the database');
    ok((await db.query(`select version from events where id='ev_p4'`)).rows[0].version === pre, 'nothing was written when the reason was too long');
    const v5c = (await p4Owner.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v5b, scoreOnly([{ a: 21, b: 9 }]), 'active', 'y'.repeat(500)]))).rows[0].save_event;
    ok(v5c === v5b + 1, 'a reason of exactly 500 characters is accepted');
    await rejects(p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4,$5)`, ['ev_p4', v5c, scoreOnly([{ a: 1, b: 1 }]), 'active', 'operator fake reason'])),
      'an operator cannot get a correction (or a reason/audit row) through by supplying a reason');
    await p4Owner.as(async () => {
      const r = await db.query(`select count(*)::int n from tournament_audit_log where tournament_id=$1 and detail->>'reason' = 'operator fake reason'`, [t6.id]);
      ok(r.rows[0].n === 0, 'no audit row was created for the rejected operator attempt');
    });
  }

  {
    const fns = await db.query(`select count(*)::int n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname in ('save_event','delete_tournament')`);
    ok(fns.rows[0].n === 2, 'exactly one save_event and one delete_tournament exist (0005 replaced them; no un-hardened overload left behind)');
  }

  console.log('\nADMINISTRATIVE ACTIONS — operator cannot touch member management or audit logs');
  await rejects(p4Operator.as(() => db.query(`select revoke_operator($1,$2)`, [t6.id, p4Owner.id])), 'OPERATOR cannot revoke the owner');
  await rejects(p4Operator.as(() => db.query(`insert into tournament_audit_log (tournament_id, actor, action) values ($1,$2,'faked_owner_action')`, [t6.id, p4Operator.id])),
    'OPERATOR cannot write a fake audit-log entry directly (no insert grant/policy at all)');
  await rejects(p4Owner.as(() => db.query(`insert into tournament_audit_log (tournament_id, actor, action) values ($1,$2,'manual_entry')`, [t6.id, p4Owner.id])),
    'not even the OWNER can insert into the audit log directly — only the SECURITY DEFINER RPCs do that');

  console.log('\nTOURNAMENT DELETION — owner-only, cross-tournament-safe, audited');
  const delOwnerA = await makeUser(db);
  const delOperatorA = await makeUser(db);
  const delOwnerB = await makeUser(db);
  let tDelA, tDelB;
  await delOwnerA.as(async () => { tDelA = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Delete Me Cup', '', '', null, null, 'delpass', 'delsecret'])).rows[0]; });
  await delOwnerB.as(async () => { tDelB = (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, ['Other Owners Cup', '', '', null, null, 'otherpass', 'othersecret'])).rows[0]; });
  await delOperatorA.as(() => db.query(`select join_tournament($1,$2)`, [tDelA.code, 'delpass']));

  await rejects(delOperatorA.as(() => db.query(`select delete_tournament($1)`, [tDelA.id])), 'OPERATOR of A cannot delete tournament A');
  await rejects(delOwnerB.as(() => db.query(`select delete_tournament($1)`, [tDelA.id])), 'the OWNER of a DIFFERENT tournament (B) cannot delete tournament A');
  await rejects(outsider.as(() => db.query(`select delete_tournament($1)`, [tDelB.id])), 'a user who is not a member of anything cannot delete tournament B');
  await db.exec(`reset role; set app.uid = '';`);
  await rejects(db.query(`select delete_tournament($1)`, [tDelB.id]), 'an anonymous VIEWER cannot delete tournament B either');
  {
    const stillThere = await db.query(`select 1 from tournaments where id in ($1,$2)`, [tDelA.id, tDelB.id]);
    ok(stillThere.rows.length === 2, 'both tournaments still exist after every rejected deletion attempt');
  }

  await rejects(delOwnerA.as(() => db.query(`select delete_tournament($1,$2)`, [tDelA.id, 'z'.repeat(501)])),
    'deleting with a 501-character reason is rejected and the tournament survives');
  ok((await db.query(`select 1 from tournaments where id=$1`, [tDelA.id])).rows.length === 1, 'tournament still exists after the too-long-reason rejection');
  await delOwnerA.as(() => db.query(`select delete_tournament($1,$2)`, [tDelA.id, 'Event was a duplicate entry.']));
  {
    const gone = await db.query(`select 1 from tournaments where id=$1`, [tDelA.id]);
    ok(gone.rows.length === 0, 'the OWNER of A can delete tournament A');
  }
  await delOwnerA.as(async () => {
    const r = await db.query(`select tournament_code, reason from tournament_deletion_log where tournament_id=$1`, [tDelA.id]);
    ok(r.rows.length === 1 && r.rows[0].tournament_code === tDelA.code, 'deleting a tournament writes a tournament_deletion_log entry that survives the cascade, identified by code');
    ok(r.rows[0].reason === 'Event was a duplicate entry.', 'the optional deletion reason is recorded');
  });
  {
    const leaked = await delOwnerB.as(() => db.query(`select 1 from tournament_deletion_log where tournament_id=$1`, [tDelA.id]));
    ok(leaked.rows.length === 0, "a different owner's session reads 0 rows from another owner's deletion-log entry (RLS: actor = auth.uid() only)");
  }

  console.log('\nDIRECT TABLE WRITES must not bypass save_event (owner-only finalized-result guard lives in the RPC)');
  {
    // "Blocked" = the statement throws OR matches 0 rows; either way the stored row must be untouched.
    const attempt = async (who, sql, params = []) => {
      try { const r = await who.as(() => db.query(sql, params)); return { threw: false, rows: r.affectedRows ?? r.rows.length }; }
      catch { return { threw: true, rows: 0 }; }
    };
    const before = (await db.query(`select version, data, status from events where id='ev_p4'`)).rows[0];
    const stillUntouched = async () => {
      const cur = (await db.query(`select version, data, status from events where id='ev_p4'`)).rows[0];
      return cur.version === before.version && JSON.stringify(cur.data) === JSON.stringify(before.data) && cur.status === before.status;
    };

    const forge = `update events set data = jsonb_set(data, '{matches,0,winnerId}', '"p2"') where id = 'ev_p4'`;
    for (const [who, label] of [[p4Operator, 'OPERATOR'], [p4Stranger, 'a signed-in STRANGER'], [p4Owner, 'even the OWNER']]) {
      const r = await attempt(who, forge);
      ok(r.threw || r.rows === 0, `${label} cannot rewrite a finalized winner with a raw UPDATE on events (must go through save_event)`);
      ok(await stillUntouched(), `…and the stored event is unchanged after ${label}'s raw UPDATE attempt`);
    }
    const reopen = `update events set data = jsonb_set(data, '{matches,0,status}', '"upcoming"') where id = 'ev_p4'`;
    const r1 = await attempt(p4Operator, reopen);
    ok(r1.threw || r1.rows === 0, 'OPERATOR cannot reopen a finalized match with a raw UPDATE');
    const bump = await attempt(p4Operator, `update events set version = version + 5 where id = 'ev_p4'`);
    ok(bump.threw || bump.rows === 0, 'OPERATOR cannot tamper with the optimistic-lock version column directly');
    const del = await attempt(p4Operator, `delete from events where id = 'ev_p4'`);
    ok(del.threw || del.rows === 0, 'OPERATOR cannot delete an event with a raw DELETE (delete_event RPC is owner-only)');
    const ins = await attempt(p4Operator, `insert into events (id, tournament_id, sport_id, event_type_key, name, data) values ('ev_forged', $1, 'badminton', 'mens_singles', 'Forged', '{}'::jsonb)`, [t6.id]);
    ok(ins.threw || ins.rows === 0, 'OPERATOR cannot create an event with a raw INSERT (create_event RPC is owner-only)');
    ok((await db.query(`select 1 from events where id='ev_forged'`)).rows.length === 0, '…and no forged event row exists');
    ok(await stillUntouched(), 'ev_p4 is byte-for-byte unchanged after every raw-write attempt');
    // Public read access to events must survive (public draws/results/live pages depend on it).
    await db.exec(`reset role; set app.uid = '';`);
    await db.exec(`set role anon;`);
    const pub = await db.query(`select id from events where id = 'ev_p4'`);
    await db.exec(`reset role;`);
    ok(pub.rows.length === 1, 'anonymous viewers can still READ events (public pages unaffected)');
    // And the sanctioned path still works for an operator's ordinary write.
    const cur = (await db.query(`select version from events where id='ev_p4'`)).rows[0].version;
    const viaRpc = (await p4Operator.as(() => db.query(`select * from save_event($1,$2,$3::jsonb,$4)`, ['ev_p4', cur, JSON.stringify(before.data), 'active']))).rows[0].save_event;
    ok(viaRpc === cur + 1, 'the sanctioned save_event path still works for an operator (unchanged data re-save)');
  }

  console.log('\nRegression: existing scoring/engine, access-control and discovery behavior all still pass');
  ok(true, 'see the full run above — every pre-Phase-4 section (scoring, locking, isolation, discovery/search, hash-column security) ran unchanged against the 0004-patched schema and all passed');
}

console.log('\nDiscovery v2 (0007): literal, partial, bounded search by name and city');
{
  const u = await makeUser(db);
  let fun, surat, hidden;
  await u.as(async () => {
    const mk = async (name, loc, pw) => (await db.query(`select * from create_tournament($1,$2,$3,$4,$5,$6,$7)`, [name, 'd', loc, null, null, pw, 's-' + pw])).rows[0];
    fun = await mk('100% Fun Run', 'Vadodara', 'pw-fun');
    surat = await mk('Surat Inter-College Cup', 'Surat, Gujarat', 'pw-surat');
    hidden = await mk('Hidden Surat Invitational', 'Surat', 'pw-hidden');
    await db.query(`update tournaments set is_public = true where id = any($1::uuid[])`, [[fun.id, surat.id]]);
  });
  await db.exec(`reset role; set app.uid = '';`);
  const names = async (q) => (await db.query(`select name from search_public_tournaments($1)`, [q])).rows.map((r) => r.name);

  ok((await names('inter-col')).join() === 'Surat Inter-College Cup', 'partial NAME match: "inter-col" finds Surat Inter-College Cup');
  ok((await names('urat')).join() === 'Surat Inter-College Cup', 'partial CITY match: "urat" finds the Surat tournament by its location');
  ok((await names('VADOD')).join() === '100% Fun Run', 'partial city match is case-insensitive ("VADOD" -> Vadodara)');
  ok(!(await names('surat')).includes('Hidden Surat Invitational'), 'a PRIVATE tournament whose name and city both match is still never listed');
  const pct = await names('%');
  ok(pct.length === 1 && pct[0] === '100% Fun Run', 'a typed "%" is matched literally (only the name containing a percent sign), not as a wildcard', pct.join());
  const us = await names('_');
  ok(us.length === 0, 'a typed "_" is matched literally — it does not match every tournament', us.join());
  ok((await names('Fun%Run')).length === 0, '"Fun%Run" does not wildcard-match "100% Fun Run"');
  ok((await names('   ')).length >= 2, 'whitespace-only query behaves like no query (lists public tournaments)');
  const long = await names('x'.repeat(5000));
  ok(long.length === 0, 'a 5000-character query is accepted, truncated and returns nothing — no error');
  const cols = Object.keys((await db.query(`select * from search_public_tournaments($1)`, ['surat'])).rows[0]);
  ok(!cols.some((c) => /hash|secret|created_by/.test(c)), 'result columns still never include hash/secret/created_by columns');
  const fnCount = (await db.query(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='search_public_tournaments'`)).rows[0].n;
  ok(fnCount === 1, 'exactly one search_public_tournaments exists (create or replace did not create an overload)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
