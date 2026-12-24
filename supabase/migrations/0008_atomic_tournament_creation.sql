-- =====================================================================
-- TourneyHQ — 0008: is_public catch-up + atomic, idempotent tournament creation
-- =====================================================================
-- FORWARD-ONLY and IDEMPOTENT. It deletes nothing, resets nothing and rewrites no
-- existing row (the only data touched is that existing tournaments receive the
-- default `is_public = false`, i.e. "unlisted" — exactly what 0003 specifies).
-- Safe to run on a project that already has tournaments, events, scores and results.
-- Run supabase/verify_applied.sql first; this migration does not depend on whether
-- 0004–0007 were applied (it touches only objects that exist from 0001 onwards).
--
-- WHY THIS EXISTS (two production errors, one chain):
--  1. "column tournaments.is_public does not exist" — this project was created before
--     is_public was part of 0001 and 0003 (the incremental patch that adds it) was never
--     applied. Every client read of a tournament selects is_public, so loading a freshly
--     created tournament failed AFTER the server had already created it.
--  2. "duplicate key value violates unique constraint events_pkey" — the client treated
--     that failed load as a failed creation. Clicking "Create & Start All" again created a
--     SECOND tournament and re-submitted the SAME event ids (events.id is the global primary
--     key), which already belonged to the first tournament.
--  Creation was a multi-step client sequence (create_tournament, then one create_event per
--  event) with no idempotency, so any failure or retry could leave orphan/duplicate rows.
--
-- WHAT THIS MIGRATION DOES
--  A. Adds tournaments.is_public (boolean not null default false) + the 0003 indexes and
--     column-level SELECT grants, and re-issues the 0007 literal search function (it needs
--     the column). Existing tournaments become unlisted; nothing becomes public by accident.
--  B. Adds tournaments.client_request_id + a unique index (created_by, client_request_id).
--  C. create_event(): a retry of the SAME add (same event id, same tournament) is now a
--     no-op instead of a primary-key error; an id owned by ANOTHER tournament is rejected
--     with a clear message. The primary key is untouched.
--  D. create_tournament_with_events(): creates the tournament, its owner membership, the
--     audit entry and ALL events in ONE transaction, keyed by a client-generated request id.
--     A retry with the same request id returns the already-created tournament and changes
--     nothing. Any failure rolls back everything (no half-created tournaments).
-- Authorization is unchanged: the caller must be signed in; ownership is derived from
-- auth.uid() inside the function; no RLS policy or existing grant is loosened.
-- =====================================================================

-- ---- A. is_public (definition identical to 0001/0003) ----------------------
alter table public.tournaments add column if not exists is_public boolean not null default false;

create index if not exists tournaments_is_public_idx on public.tournaments (is_public);
create index if not exists tournaments_name_lower_idx on public.tournaments (lower(name));
create index if not exists tournaments_location_lower_idx on public.tournaments (lower(location));

-- Column-level SELECT (0003): the password/owner-secret hashes and created_by stay unreadable
-- to API roles. Re-issuing it is idempotent, and it is what the app's column list expects.
revoke select on public.tournaments from anon, authenticated;
grant select (id, code, name, description, location, start_date, end_date, status, is_public, created_at, updated_at)
  on public.tournaments to anon, authenticated;

create or replace function public.search_public_tournaments(p_query text default null)
returns table (
  id uuid, code text, name text, description text, location text,
  start_date date, end_date date, status text, is_public boolean,
  created_at timestamptz, updated_at timestamptz
)
language sql stable security definer set search_path = public as $$
  with q as (select lower(left(btrim(coalesce(p_query, '')), 100)) as term)
  select t.id, t.code, t.name, t.description, t.location, t.start_date, t.end_date,
         t.status, t.is_public, t.created_at, t.updated_at
  from public.tournaments t, q
  where t.is_public = true
    and (
      q.term = ''
      or strpos(lower(t.name), q.term) > 0
      or strpos(lower(coalesce(t.location, '')), q.term) > 0
    )
  order by t.updated_at desc, t.id
  limit 50;
$$;
grant execute on function public.search_public_tournaments(text) to anon, authenticated;

-- ---- B. idempotency key ----------------------------------------------------
alter table public.tournaments add column if not exists client_request_id uuid;
create unique index if not exists tournaments_creator_request_uniq
  on public.tournaments (created_by, client_request_id) where client_request_id is not null;

-- ---- C. create_event: idempotent for the same tournament, clear error otherwise
create or replace function public.create_event(
  p_event_id text, p_tournament_id uuid, p_sport_id text, p_event_type_key text, p_name text, p_data jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare v_existing uuid;
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can add events.'; end if;
  select e.tournament_id into v_existing from public.events e where e.id = p_event_id;
  if found then
    if v_existing = p_tournament_id then return; end if;  -- the same "add" being retried: nothing to do
    raise exception 'Event id is already in use.';
  end if;
  insert into public.events (id, tournament_id, sport_id, event_type_key, name, data)
    values (p_event_id, p_tournament_id, p_sport_id, p_event_type_key, p_name, p_data);
end;
$$;

-- ---- D. atomic + idempotent creation ----------------------------------------
create or replace function public.create_tournament_with_events(
  p_request_id uuid,
  p_name text, p_description text, p_location text,
  p_start_date date, p_end_date date, p_is_public boolean,
  p_access_password text, p_owner_secret text,
  p_events jsonb
) returns table (tournament_id uuid, tournament_code text, was_created boolean)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_code text;
  ev jsonb;
  v_eid text;
  v_ids text[] := '{}';
  v_status text;
begin
  if v_uid is null then raise exception 'Sign-in required.'; end if;
  if p_request_id is null then raise exception 'A request id is required.'; end if;

  -- Retry of a request that already succeeded (for THIS user): return it, change nothing.
  select t.id, t.code into v_id, v_code
    from public.tournaments t where t.created_by = v_uid and t.client_request_id = p_request_id;
  if found then
    return query select v_id, v_code, false;
    return;
  end if;

  if length(coalesce(p_access_password, '')) < 4 then raise exception 'Password must be at least 4 characters.'; end if;
  if p_events is null then p_events := '[]'::jsonb; end if;
  if jsonb_typeof(p_events) <> 'array' then raise exception 'Events must be a list.'; end if;
  if jsonb_array_length(p_events) > 50 then raise exception 'Too many events (maximum 50).'; end if;

  v_code := public.generate_tournament_code(p_name);
  insert into public.tournaments
    (code, name, description, location, start_date, end_date, is_public,
     access_password_hash, owner_secret_hash, created_by, client_request_id)
  values
    (v_code, p_name, coalesce(p_description, ''), coalesce(p_location, ''), p_start_date, p_end_date, coalesce(p_is_public, false),
     crypt(p_access_password, gen_salt('bf', 10)), crypt(p_owner_secret, gen_salt('bf', 10)), v_uid, p_request_id)
  on conflict (created_by, client_request_id) where client_request_id is not null do nothing
  returning tournaments.id into v_id;

  if v_id is null then
    -- A concurrent call with the same request id won the race and has committed: return its result.
    select t.id, t.code into v_id, v_code
      from public.tournaments t where t.created_by = v_uid and t.client_request_id = p_request_id;
    return query select v_id, v_code, false;
    return;
  end if;

  insert into public.tournament_members (tournament_id, user_id, role, label) values (v_id, v_uid, 'owner', 'Creator');
  insert into public.tournament_audit_log (tournament_id, actor, action) values (v_id, v_uid, 'tournament_created');

  for ev in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(ev) <> 'object' then raise exception 'Each event must be an object.'; end if;
    v_eid := btrim(coalesce(ev->>'id', ''));
    if v_eid = '' or length(v_eid) > 100 then raise exception 'Every event needs an id (1-100 characters).'; end if;
    if coalesce(btrim(ev->>'sportId'), '') = '' or coalesce(btrim(ev->>'eventTypeKey'), '') = ''
       or coalesce(btrim(ev->>'name'), '') = '' then
      raise exception 'Event "%" is missing its sport, type or name.', v_eid;
    end if;
    if v_eid = any (v_ids) then raise exception 'Event id "%" appears twice in this request.', v_eid; end if;
    v_ids := v_ids || v_eid;
    if exists (select 1 from public.events e where e.id = v_eid) then
      raise exception 'Event id "%" is already in use by another tournament.', v_eid;
    end if;
    v_status := case when ev->>'status' in ('setup', 'active', 'completed') then ev->>'status' else 'setup' end;
    insert into public.events (id, tournament_id, sport_id, event_type_key, name, status, data)
    values (v_eid, v_id, ev->>'sportId', ev->>'eventTypeKey', ev->>'name', v_status,
            jsonb_set(jsonb_set(ev, '{id}', to_jsonb(v_eid)), '{tournamentId}', to_jsonb(v_id::text)));
  end loop;

  return query select v_id, v_code, true;
end;
$$;

revoke execute on function public.create_tournament_with_events(uuid, text, text, text, date, date, boolean, text, text, jsonb) from public, anon;
grant execute on function public.create_tournament_with_events(uuid, text, text, text, date, date, boolean, text, text, jsonb) to authenticated;
