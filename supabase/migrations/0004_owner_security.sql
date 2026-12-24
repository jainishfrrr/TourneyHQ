-- =====================================================================
-- TourneyHQ — 0004: owner/creator security hardening
-- =====================================================================
-- Additive, idempotent patch. Does not rewrite 0001/0002/0003, does not
-- touch the tournament engine (bracketGenerator/scoringService/etc. stay
-- pure TypeScript, untouched), and does not remove any existing RPC,
-- policy, grant or table. This migration only:
--
--  1. Extends save_event() (the single RPC every event write already goes
--     through) so that correcting, reopening or deleting the result of a
--     match that is already `completed` requires OWNER membership — not
--     just operator-or-owner. Everything save_event already did (version
--     guard, lock check, operator-or-owner for ordinary writes, the
--     event_saved audit row) is unchanged; this is a strictly additive
--     check layered on top, and it is enforced inside the RPC itself
--     (SECURITY DEFINER, re-derives the tournament from the event row,
--     never trusts a client-supplied role) — not in React.
--
--  2. Adds delete_tournament() — previously tournament deletion went
--     through a raw `delete from tournaments ... ` guarded only by the
--     `tournaments_delete_owner` RLS policy. That policy already
--     correctly restricted deletion to the owner, but produced no audit
--     trail (and a raw multi-row DELETE grant is a wider blast radius
--     than a single-purpose RPC). This migration revokes the raw DELETE
--     grant and replaces it with an RPC that re-verifies ownership itself
--     and writes a deletion-log entry *before* the row (and its
--     cascade-deleted audit_log/members/events rows) disappears.
--
-- Every other owner-only RPC from 0001 (change_tournament_password,
-- add_operator, revoke_operator, lock_tournament, create_event,
-- delete_event) was reviewed and already correctly checks
-- public.is_owner(p_tournament_id) before doing anything — they are
-- unchanged here.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. tournament_deletion_log — survives the tournament it logs (no FK
--    cascade to `tournaments`, deliberately: the whole point is for the
--    record to outlive the row being deleted). Only a member who WAS the
--    acting owner can ever read their own deletion rows back; there is no
--    insert/update/delete grant for clients at all — the only way a row
--    gets in here is through delete_tournament() below.
-- ---------------------------------------------------------------------

create table if not exists public.tournament_deletion_log (
  id bigint generated always as identity primary key,
  tournament_id uuid not null,
  tournament_code text,
  tournament_name text,
  actor uuid references auth.users(id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists deletion_log_actor_idx on public.tournament_deletion_log (actor, created_at desc);

alter table public.tournament_deletion_log enable row level security;

drop policy if exists deletion_log_select_actor on public.tournament_deletion_log;
create policy deletion_log_select_actor on public.tournament_deletion_log for select
  using (actor = auth.uid());

-- RLS only filters rows a role already has the table privilege to see —
-- without this grant the policy above is unreachable and every select gets
-- a flat permission-denied. No insert/update/delete grant is given at all:
-- rows are only ever written by delete_tournament()'s SECURITY DEFINER body.
grant select on public.tournament_deletion_log to authenticated;

-- ---------------------------------------------------------------------
-- 2. delete_tournament() — the only way a tournament is ever deleted now.
--    Re-derives ownership from auth.uid() + tournament_members, exactly
--    like every other owner-only RPC; never trusts a role the client
--    claims to have. A member of tournament A who is OWNER of A gets
--    is_owner(B) = false for any other tournament B, so this can never
--    cross tournament boundaries.
-- ---------------------------------------------------------------------

create or replace function public.delete_tournament(p_tournament_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_name text;
begin
  if auth.uid() is null then raise exception 'Sign-in required.'; end if;
  if not public.is_owner(p_tournament_id) then raise exception 'Only the tournament owner can delete this tournament.'; end if;
  select code, name into v_code, v_name from public.tournaments where id = p_tournament_id;
  insert into public.tournament_deletion_log (tournament_id, tournament_code, tournament_name, actor, reason)
    values (p_tournament_id, v_code, v_name, auth.uid(), nullif(btrim(coalesce(p_reason, '')), ''));
  -- cascades: tournament_members, events, tournament_audit_log for this
  -- tournament are all `on delete cascade` from tournaments (0001) — same
  -- cleanup a raw DELETE would have triggered, now with a surviving log.
  delete from public.tournaments where id = p_tournament_id;
end;
$$;

-- Raw client DELETE on tournaments is no longer permitted at all — every
-- deletion must go through delete_tournament() above, so it is always
-- audited and always re-verifies ownership itself regardless of what RLS
-- policy exists. (The tournaments_delete_owner RLS policy from 0001 is
-- left in place as harmless defense in depth; without the table grant it
-- can never be reached by a client.)
revoke delete on public.tournaments from authenticated;

grant execute on function public.delete_tournament(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. save_event() — extended with an owner-only guard for corrections to
--    already-`completed` matches, plus an optional reason recorded on
--    those corrections. Ordinary writes (scoring a match that was not
--    yet completed, schedule/venue edits, walkovers on an unplayed match,
--    etc.) behave exactly as before for any operator-or-owner member.
--
--    What counts as "correcting a completed match": for every match in
--    the event's *current* stored data whose status is already
--    'completed', the incoming p_data must keep that same match
--    completed with the same winnerId/resultType/score. Any difference
--    (reopened to upcoming/live, winner changed, score changed, or the
--    match entry removed outright) is a correction/reopen/delete-result
--    and requires OWNER membership. An operator attempting any of this
--    gets a clear rejection — the write never happens.
-- ---------------------------------------------------------------------

-- `create or replace function` matches by argument TYPES, not by name —
-- adding a 5th parameter here means the old 4-arg save_event(text,
-- bigint, jsonb, text) would otherwise be left behind as a second,
-- un-hardened overload that still lacks the owner-only correction guard
-- below (a trivial bypass: call the old signature instead of the new
-- one). Drop it explicitly first so exactly one save_event exists.
drop function if exists public.save_event(text, bigint, jsonb, text);

create or replace function public.save_event(
  p_event_id text, p_expected_version bigint, p_data jsonb, p_status text, p_reason text default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_tournament_id uuid;
  v_locked boolean;
  v_new_version bigint;
  v_old_data jsonb;
  v_is_owner boolean;
  v_old_matches jsonb;
  v_new_matches jsonb;
  v_has_correction boolean := false;
  v_correction_detail jsonb := '[]'::jsonb;
  old_m jsonb;
  new_m jsonb;
  v_mid text;
begin
  select tournament_id, data into v_tournament_id, v_old_data from public.events where id = p_event_id;
  if v_tournament_id is null then raise exception 'Event not found.'; end if;
  if not public.is_operator_or_owner(v_tournament_id) then raise exception 'Not authorized for this tournament.'; end if;
  select (t.status = 'locked') into v_locked from public.tournaments t where t.id = v_tournament_id;
  if v_locked then raise exception 'Tournament is locked.'; end if;

  v_is_owner := public.is_owner(v_tournament_id);
  v_old_matches := coalesce(v_old_data->'matches', '[]'::jsonb);
  v_new_matches := coalesce(p_data->'matches', '[]'::jsonb);

  for old_m in select * from jsonb_array_elements(v_old_matches) loop
    if old_m->>'status' = 'completed' then
      v_mid := old_m->>'id';
      new_m := null;
      select m into new_m from jsonb_array_elements(v_new_matches) m where m->>'id' = v_mid limit 1;
      if new_m is null
         or (new_m->>'status') is distinct from 'completed'
         or (new_m->>'winnerId') is distinct from (old_m->>'winnerId')
         or (new_m->>'resultType') is distinct from (old_m->>'resultType')
         or (new_m->'score') is distinct from (old_m->'score')
      then
        if not v_is_owner then
          raise exception 'Only the tournament owner can reopen, correct or delete a finalized match result.';
        end if;
        v_has_correction := true;
        v_correction_detail := v_correction_detail || jsonb_build_object(
          'matchId', v_mid,
          'previousWinnerId', old_m->>'winnerId',
          'previousResultType', old_m->>'resultType',
          'previousScore', old_m->'score',
          'newStatus', coalesce(new_m->>'status', 'result_deleted'),
          'newWinnerId', new_m->>'winnerId'
        );
      end if;
    end if;
  end loop;

  update public.events e
    set data = p_data, status = coalesce(p_status, e.status), version = e.version + 1
    where e.id = p_event_id and e.version = p_expected_version
    returning e.version into v_new_version;

  if v_new_version is null then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;

  if v_has_correction then
    insert into public.tournament_audit_log (tournament_id, event_id, actor, action, detail)
      values (v_tournament_id, p_event_id, auth.uid(), 'owner_result_corrected',
        jsonb_build_object('matches', v_correction_detail, 'reason', nullif(btrim(coalesce(p_reason, '')), '')));
  else
    insert into public.tournament_audit_log (tournament_id, event_id, actor, action)
      values (v_tournament_id, p_event_id, auth.uid(), 'event_saved');
  end if;
  return v_new_version;
end;
$$;

-- save_event's grant is unchanged (already granted to authenticated in
-- 0001); re-stating it here is harmless and keeps this file runnable on
-- its own against a project that somehow lacks it.
grant execute on function public.save_event(text, bigint, jsonb, text, text) to authenticated;
