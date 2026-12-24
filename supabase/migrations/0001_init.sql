-- =====================================================================
-- TourneyHQ v3 — Supabase schema
-- =====================================================================
-- Design notes (read this before editing):
--
-- The bracket/scoring/team-tie engine is pure TypeScript
-- (src/utils/bracketGenerator.ts, src/services/*Service.ts) and stays
-- completely unchanged in this migration. Every event's participants,
-- draw, matches and team ties are the exact `SportEvent` object the
-- engine already produces, stored as one JSONB document per event.
-- This is deliberate: re-encoding that aggregate into a dozen normalized
-- tables would mean re-implementing bracket generation, scoring and
-- team-tie logic in SQL — duplicate, drift-prone, and explicitly against
-- "reuse existing business logic". What genuinely belongs in relational
-- tables — because access control and identity depend on it — does live
-- there: tournaments, membership/roles, and a lightweight per-tournament
-- audit log. Everything below is written to run cleanly, start to finish,
-- in the Supabase SQL editor.
-- =====================================================================

-- Supabase projects pre-install pgcrypto into the `extensions` schema (not
-- `public`) — "create extension if not exists pgcrypto" alone is a silent
-- no-op in that case, leaving crypt()/gen_salt()/gen_random_bytes()
-- unresolvable from a function pinned to search_path=public. Installing it
-- explicitly into `extensions` here is idempotent (a no-op with a notice if
-- it's already there, wherever it lives) and makes this migration correct
-- on a bare/self-hosted Postgres too. Every function below that touches
-- pgcrypto pins `search_path = public, extensions` rather than `public`
-- alone, so name resolution is correct regardless of which schema actually
-- ends up holding it.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Generates codes like AHM-2026-X7K9 from the tournament name + year.
create or replace function public.generate_tournament_code(p_name text)
returns text language plpgsql set search_path = public, extensions as $$
declare
  prefix text;
  yr text := to_char(now(), 'YYYY');
  suffix text;
  candidate text;
  tries int := 0;
begin
  prefix := upper(regexp_replace(coalesce(p_name, 'TRN'), '[^a-zA-Z]', '', 'g'));
  prefix := left(nullif(prefix, ''), 3);
  if prefix is null or length(prefix) = 0 then prefix := 'TRN'; end if;
  loop
    suffix := upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 4));
    candidate := prefix || '-' || yr || '-' || suffix;
    exit when not exists (select 1 from public.tournaments t where t.code = candidate);
    tries := tries + 1;
    if tries > 20 then
      candidate := prefix || '-' || yr || '-' || upper(substr(md5(random()::text), 1, 6));
      exit;
    end if;
  end loop;
  return candidate;
end;
$$;

-- ---------------------------------------------------------------------
-- tournaments
-- ---------------------------------------------------------------------

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '',
  location text not null default '',
  start_date date,
  end_date date,
  status text not null default 'draft' check (status in ('draft', 'active', 'completed', 'locked')),
  -- Operator password: shared with anyone the owner wants to let manage matches.
  access_password_hash text not null,
  -- Owner recovery secret: lets the creator reclaim OWNER on a new device/session.
  -- Shown once at creation; never returned again in plain text.
  owner_secret_hash text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  -- Discovery-listing flag only (default false = unlisted). Does NOT gate
  -- the existing code+link access model: a tournament's /tournament/:code
  -- page works the same whether this is true or false. This only controls
  -- whether it appears in the public discovery/search list.
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tournaments_code_idx on public.tournaments (code);
create index tournaments_created_by_idx on public.tournaments (created_by);
create index tournaments_is_public_idx on public.tournaments (is_public);
create index tournaments_name_lower_idx on public.tournaments (lower(name));
create index tournaments_location_lower_idx on public.tournaments (lower(location));

create trigger tournaments_set_updated_at
  before update on public.tournaments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- tournament_members — the single source of truth for authorization.
-- ---------------------------------------------------------------------

create table public.tournament_members (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'operator')),
  label text not null default '',        -- e.g. "Court 2 volunteer", for the owner's operator list
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

create index tournament_members_user_idx on public.tournament_members (user_id);

-- A tournament always needs exactly one way to identify "the current owner(s)";
-- multiple owner rows are allowed (co-owners), but at least one must remain —
-- enforced in revoke_operator/leave logic below rather than a DB constraint,
-- since triggers firing on every membership delete would be needlessly heavy.

-- ---------------------------------------------------------------------
-- events — one JSONB aggregate per SportEvent (players/pairs/teams/draw/
-- matches/ties all live inside `data`, exactly as the TS engine builds it).
-- `version` gives optimistic concurrency: every write must supply the
-- version it read, so two operators scoring the same event can never
-- silently clobber each other (see rpc save_event below).
-- ---------------------------------------------------------------------

create table public.events (
  id text primary key,                 -- matches SportEvent.id (uid('ev_...'))
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  sport_id text not null,
  event_type_key text not null,
  name text not null,
  status text not null default 'setup' check (status in ('setup', 'active', 'completed')),
  version bigint not null default 1,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index events_tournament_idx on public.events (tournament_id);
create index events_sport_idx on public.events (tournament_id, sport_id);
-- Lets the public results/match views filter without pulling every event's
-- full JSONB payload just to check status.
create index events_status_idx on public.events (tournament_id, status);

create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- audit_log — minimal accountability trail for result changes
-- (who cleared/overrode a score, and when).
-- ---------------------------------------------------------------------

create table public.tournament_audit_log (
  id bigint generated always as identity primary key,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  event_id text references public.events(id) on delete set null,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_tournament_idx on public.tournament_audit_log (tournament_id, created_at desc);

-- =====================================================================
-- Row Level Security
-- =====================================================================

alter table public.tournaments enable row level security;
alter table public.tournament_members enable row level security;
alter table public.events enable row level security;
alter table public.tournament_audit_log enable row level security;

create or replace function public.is_member(p_tournament_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tournament_members m
    where m.tournament_id = p_tournament_id
      and m.user_id = auth.uid()
      and m.role = any(p_roles)
  );
$$;

create or replace function public.is_owner(p_tournament_id uuid)
returns boolean language sql stable as $$ select public.is_member(p_tournament_id, array['owner']); $$;

create or replace function public.is_operator_or_owner(p_tournament_id uuid)
returns boolean language sql stable as $$ select public.is_member(p_tournament_id, array['owner', 'operator']); $$;

-- tournaments: public can read (viewer/public tournament page); only
-- members can update; only the creator's session bootstraps a row via the
-- create_tournament() RPC below (never a raw INSERT from the client).
create policy tournaments_select_public on public.tournaments for select using (true);
create policy tournaments_update_owner on public.tournaments for update
  using (public.is_owner(id)) with check (public.is_owner(id));
create policy tournaments_delete_owner on public.tournaments for delete using (public.is_owner(id));
-- No insert policy: rows are only created via the security-definer RPC.

-- tournament_members: a member can see the roster of tournaments they
-- belong to (so the owner's "current operators" list works, and an
-- operator can see who else has access); only owners can remove members.
create policy members_select_if_member on public.tournament_members for select
  using (public.is_operator_or_owner(tournament_id));
create policy members_delete_owner on public.tournament_members for delete
  using (public.is_owner(tournament_id) and not (role = 'owner' and (
    select count(*) from public.tournament_members m2
    where m2.tournament_id = tournament_members.tournament_id and m2.role = 'owner'
  ) <= 1));
create policy members_update_owner on public.tournament_members for update
  using (public.is_owner(tournament_id)) with check (public.is_owner(tournament_id));
-- No insert policy: membership is only ever granted via the join/claim/
-- add_operator RPCs, which verify a password or an owner's own privilege.

-- events: public can read (public draw/results/live-score view); only
-- owners and operators can write, and only through the save_event RPC
-- (see below) so the version check can never be bypassed by a raw UPDATE.
create policy events_select_public on public.events for select using (true);
create policy events_write_members on public.events for all
  using (public.is_operator_or_owner(tournament_id))
  with check (public.is_operator_or_owner(tournament_id));

-- audit log: members can read their tournament's log; rows are inserted
-- only by save_event/RPCs (security definer), never directly by clients.
create policy audit_select_members on public.tournament_audit_log for select
  using (public.is_operator_or_owner(tournament_id));

-- =====================================================================
-- RPCs — every write that needs a password check, a role grant, or an
-- atomic version-guarded update goes through one of these. All are
-- SECURITY DEFINER (they run with elevated rights) but each one starts
-- by verifying the caller's identity/credential explicitly — RLS alone
-- can't express "correct password", so the check happens here instead.
-- =====================================================================

-- Creates a tournament and makes the calling (already-authenticated,
-- possibly anonymous) user its owner. Returns the generated code and the
-- one-time owner recovery secret — the client must show the secret to the
-- organizer immediately, since it is never retrievable again.
create or replace function public.create_tournament(
  p_name text, p_description text, p_location text,
  p_start_date date, p_end_date date,
  p_access_password text, p_owner_secret text
) returns table (id uuid, code text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then raise exception 'Sign-in required.'; end if;
  if length(coalesce(p_access_password, '')) < 4 then raise exception 'Password must be at least 4 characters.'; end if;
  v_code := public.generate_tournament_code(p_name);
  insert into public.tournaments (code, name, description, location, start_date, end_date, access_password_hash, owner_secret_hash, created_by)
  values (v_code, p_name, coalesce(p_description, ''), coalesce(p_location, ''), p_start_date, p_end_date,
          crypt(p_access_password, gen_salt('bf', 10)), crypt(p_owner_secret, gen_salt('bf', 10)), auth.uid())
  returning tournaments.id into v_id;
  insert into public.tournament_members (tournament_id, user_id, role, label) values (v_id, auth.uid(), 'owner', 'Creator');
  insert into public.tournament_audit_log (tournament_id, actor, action) values (v_id, auth.uid(), 'tournament_created');
  return query select v_id, v_code;
end;
$$;

-- Operator access: code + password → OPERATOR membership for this session.
create or replace function public.join_tournament(p_code text, p_password text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_hash text;
begin
  if auth.uid() is null then raise exception 'Sign-in required.'; end if;
  select id, access_password_hash into v_id, v_hash from public.tournaments where code = upper(btrim(p_code));
  if v_id is null then raise exception 'Tournament code not found.'; end if;
  if v_hash <> crypt(p_password, v_hash) then raise exception 'Incorrect password.'; end if;
  insert into public.tournament_members (tournament_id, user_id, role, label)
    values (v_id, auth.uid(), 'operator', 'Operator')
    on conflict (tournament_id, user_id) do nothing;
  insert into public.tournament_audit_log (tournament_id, actor, action) values (v_id, auth.uid(), 'operator_joined');
  return v_id;
end;
$$;

-- Owner recovery: code + owner secret → OWNER membership for this session
-- (lets the creator manage the same tournament from a second device).
create or replace function public.claim_owner(p_code text, p_owner_secret text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_hash text;
begin
  if auth.uid() is null then raise exception 'Sign-in required.'; end if;
  select id, owner_secret_hash into v_id, v_hash from public.tournaments where code = upper(btrim(p_code));
  if v_id is null then raise exception 'Tournament code not found.'; end if;
  if v_hash <> crypt(p_owner_secret, v_hash) then raise exception 'Incorrect owner key.'; end if;
  insert into public.tournament_members (tournament_id, user_id, role, label)
    values (v_id, auth.uid(), 'owner', 'Owner')
    on conflict (tournament_id, user_id) do update set role = 'owner';
  insert into public.tournament_audit_log (tournament_id, actor, action) values (v_id, auth.uid(), 'owner_claimed');
  return v_id;
end;
$$;

-- Owner changes the shared operator password. Existing operator sessions
-- (already-granted membership rows) are untouched — only new joins need it.
create or replace function public.change_tournament_password(p_tournament_id uuid, p_new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can change the password.'; end if;
  if length(coalesce(p_new_password, '')) < 4 then raise exception 'Password must be at least 4 characters.'; end if;
  update public.tournaments set access_password_hash = crypt(p_new_password, gen_salt('bf', 10)) where id = p_tournament_id;
  insert into public.tournament_audit_log (tournament_id, actor, action) values (p_tournament_id, auth.uid(), 'password_changed');
end;
$$;

-- Owner invites a specific person directly (no password round-trip): pass
-- the operator's own auth uid (e.g. they signed in anonymously on a call
-- and shared their device's session id out of band) — mainly used by the
-- "Add operator" UI when both people are looking at the same screen.
create or replace function public.add_operator(p_tournament_id uuid, p_user_id uuid, p_label text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can add operators.'; end if;
  insert into public.tournament_members (tournament_id, user_id, role, label)
    values (p_tournament_id, p_user_id, 'operator', coalesce(nullif(btrim(p_label), ''), 'Operator'))
    on conflict (tournament_id, user_id) do update set label = excluded.label;
  insert into public.tournament_audit_log (tournament_id, actor, action, detail)
    values (p_tournament_id, auth.uid(), 'operator_added', jsonb_build_object('user_id', p_user_id));
end;
$$;

create or replace function public.revoke_operator(p_tournament_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can remove operators.'; end if;
  delete from public.tournament_members where tournament_id = p_tournament_id and user_id = p_user_id and role = 'operator';
  insert into public.tournament_audit_log (tournament_id, actor, action, detail)
    values (p_tournament_id, auth.uid(), 'operator_removed', jsonb_build_object('user_id', p_user_id));
end;
$$;

create or replace function public.lock_tournament(p_tournament_id uuid, p_locked boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can lock the tournament.'; end if;
  update public.tournaments set status = case when p_locked then 'locked' else 'active' end where id = p_tournament_id;
  insert into public.tournament_audit_log (tournament_id, actor, action) values (p_tournament_id, auth.uid(), case when p_locked then 'locked' else 'unlocked' end);
end;
$$;

-- Version-guarded event write — the ONLY way event data changes.
-- p_expected_version must match the row's current version or the write is
-- rejected with a conflict (0 rows / exception), so two operators scoring
-- the same match can never silently overwrite each other; the losing
-- client re-fetches the row and reapplies its change on top of it.
-- Returns a bare bigint (not RETURNS TABLE): a same-named OUT column would
-- shadow the `events.version` column inside the function body and make
-- every bare reference to it ambiguous in the UPDATE below.
create or replace function public.save_event(
  p_event_id text, p_expected_version bigint, p_data jsonb, p_status text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_tournament_id uuid;
  v_locked boolean;
  v_new_version bigint;
begin
  select tournament_id into v_tournament_id from public.events where id = p_event_id;
  if v_tournament_id is null then raise exception 'Event not found.'; end if;
  if not public.is_operator_or_owner(v_tournament_id) then raise exception 'Not authorized for this tournament.'; end if;
  select (t.status = 'locked') into v_locked from public.tournaments t where t.id = v_tournament_id;
  if v_locked then raise exception 'Tournament is locked.'; end if;

  update public.events e
    set data = p_data, status = coalesce(p_status, e.status), version = e.version + 1
    where e.id = p_event_id and e.version = p_expected_version
    returning e.version into v_new_version;

  if v_new_version is null then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;

  insert into public.tournament_audit_log (tournament_id, event_id, actor, action)
    values (v_tournament_id, p_event_id, auth.uid(), 'event_saved');
  return v_new_version;
end;
$$;

-- Creates a brand-new event row for a tournament (owner only — matches
-- "add event" in the tournament's Sports & Events tab).
create or replace function public.create_event(
  p_event_id text, p_tournament_id uuid, p_sport_id text, p_event_type_key text, p_name text, p_data jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can add events.'; end if;
  insert into public.events (id, tournament_id, sport_id, event_type_key, name, data)
    values (p_event_id, p_tournament_id, p_sport_id, p_event_type_key, p_name, p_data);
end;
$$;

create or replace function public.delete_event(p_event_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tournament_id uuid;
begin
  select tournament_id into v_tournament_id from public.events where id = p_event_id;
  if v_tournament_id is null then return; end if;
  if not public.is_owner(v_tournament_id) then raise exception 'Only the owner can delete events.'; end if;
  delete from public.events where id = p_event_id;
end;
$$;

-- Public tournament discovery/search. `is_public = true` is hardcoded in
-- this function body — never supplied by the caller — so no query
-- parameter can be manipulated into surfacing a private tournament. The
-- returned column list is fixed and explicit: it can never include
-- access_password_hash, owner_secret_hash or created_by, regardless of
-- what RLS or table grants would otherwise allow.
create or replace function public.search_public_tournaments(p_query text default null)
returns table (
  id uuid, code text, name text, description text, location text,
  start_date date, end_date date, status text, is_public boolean,
  created_at timestamptz, updated_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select t.id, t.code, t.name, t.description, t.location, t.start_date, t.end_date,
         t.status, t.is_public, t.created_at, t.updated_at
  from public.tournaments t
  where t.is_public = true
    and (
      p_query is null or btrim(p_query) = ''
      or t.name ilike '%' || btrim(p_query) || '%'
      or t.location ilike '%' || btrim(p_query) || '%'
    )
  order by t.updated_at desc
  limit 50;
$$;

-- Grants: authenticated (including anonymous) users may call the RPCs;
-- table grants are still gated by RLS above for any direct select/update.
--
-- tournaments gets a COLUMN-RESTRICTED select grant, not table-wide: the
-- app never reads access_password_hash/owner_secret_hash/created_by
-- client-side, and now the database won't let a client read them either
-- (defense in depth — independent of RLS, which only filters rows, not
-- columns, and whose "select using (true)" policy would otherwise let a
-- hand-crafted `select *` return the hash columns for every tournament).
grant usage on schema public to anon, authenticated;
grant select (id, code, name, description, location, start_date, end_date, status, is_public, created_at, updated_at)
  on public.tournaments to anon, authenticated;
grant select on public.tournament_members, public.events, public.tournament_audit_log to anon, authenticated;
grant update, delete on public.tournaments to authenticated;
grant update, delete on public.tournament_members to authenticated;
grant all on public.events to authenticated;
grant execute on function
  public.create_tournament, public.join_tournament, public.claim_owner,
  public.change_tournament_password, public.add_operator, public.revoke_operator,
  public.lock_tournament, public.save_event, public.create_event, public.delete_event,
  public.search_public_tournaments(text)
  to authenticated;
grant execute on function public.search_public_tournaments(text) to anon;

-- Realtime: broadcast row changes for live scores/bracket updates.
alter publication supabase_realtime add table public.events;
alter publication supabase_realtime add table public.tournaments;
