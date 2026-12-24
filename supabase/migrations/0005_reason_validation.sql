-- =====================================================================
-- TourneyHQ — 0005: server-side validation of the optional owner reason
-- =====================================================================
-- Corrective patch on top of 0004 (0001–0004 are untouched). The client now
-- sends an optional reason with owner corrections/deletions and caps it at
-- 500 characters for UX, but a client-side limit is never a security
-- boundary — so the database enforces the same rules itself:
--
--   * NULL / empty / whitespace-only reason  → stored as "no reason" (NULL)
--   * reason longer than 500 characters       → rejected, nothing written
--   * the acting user is always auth.uid() and the acting role is derived
--     from tournament_members inside the function; the audit row also
--     records that derived role ('owner') so a client can never supply
--     either one.
--
-- Same signatures as 0004, so `create or replace` genuinely replaces the
-- functions (no extra overload is created). Bodies are 0004's, plus the
-- reason validation and the derived `actorRole` audit field. Idempotent.
-- =====================================================================

create or replace function public.delete_tournament(p_tournament_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_name text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if auth.uid() is null then raise exception 'Sign-in required.'; end if;
  if not public.is_owner(p_tournament_id) then raise exception 'Only the tournament owner can delete this tournament.'; end if;
  if char_length(v_reason) > 500 then raise exception 'Reason is too long (max 500 characters).'; end if;
  select code, name into v_code, v_name from public.tournaments where id = p_tournament_id;
  insert into public.tournament_deletion_log (tournament_id, tournament_code, tournament_name, actor, reason)
    values (p_tournament_id, v_code, v_name, auth.uid(), v_reason);
  delete from public.tournaments where id = p_tournament_id;
end;
$$;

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
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  old_m jsonb;
  new_m jsonb;
  v_mid text;
begin
  select tournament_id, data into v_tournament_id, v_old_data from public.events where id = p_event_id;
  if v_tournament_id is null then raise exception 'Event not found.'; end if;
  if not public.is_operator_or_owner(v_tournament_id) then raise exception 'Not authorized for this tournament.'; end if;
  select (t.status = 'locked') into v_locked from public.tournaments t where t.id = v_tournament_id;
  if v_locked then raise exception 'Tournament is locked.'; end if;
  if char_length(v_reason) > 500 then raise exception 'Reason is too long (max 500 characters).'; end if;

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
        jsonb_build_object('matches', v_correction_detail, 'reason', v_reason, 'actorRole', 'owner'));
  else
    insert into public.tournament_audit_log (tournament_id, event_id, actor, action)
      values (v_tournament_id, p_event_id, auth.uid(), 'event_saved');
  end if;
  return v_new_version;
end;
$$;

grant execute on function public.delete_tournament(uuid, text) to authenticated;
grant execute on function public.save_event(text, bigint, jsonb, text, text) to authenticated;
