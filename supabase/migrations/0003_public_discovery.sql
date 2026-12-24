-- =====================================================================
-- TourneyHQ — 0003: public tournament discovery (search by name/city)
-- =====================================================================
-- Incremental patch for an already-migrated real project; idempotent, safe
-- to run multiple times, changes no existing row's data except backfilling
-- the new `is_public` column to its default (false — unlisted). 0001_init.sql
-- has also been updated in place so a FRESH project has this from the start.
--
-- What this adds:
--  * tournaments.is_public — a discovery-listing flag only. It does NOT
--    change the existing code+link access model: a tournament's
--    /tournament/:code page, sharing link and QR code keep working
--    exactly as before, public or private. It only controls whether the
--    tournament is LISTED in the new public discovery/search list.
--  * search_public_tournaments(text) — the only entry point the app uses
--    for discovery. `is_public = true` is hardcoded in the function body,
--    not supplied by the caller, so no query parameter can be
--    manipulated into surfacing a private tournament. Its return columns
--    are a fixed, explicit list that never includes
--    access_password_hash / owner_secret_hash / created_by.
--  * Column-level grant hardening on public.tournaments: anon/authenticated
--    no longer have table-wide SELECT — only on the specific safe columns.
--    This closes a latent over-broad grant from 0001 (the app never read
--    the hash columns client-side, but the original table-wide
--    `grant select ... to anon, authenticated` technically allowed any
--    client to read them with a hand-crafted `select *`). This is
--    defense in depth, independent of RLS, which only filters rows, not
--    columns.
--
-- Nothing here touches tournament_members, events, tournament_audit_log,
-- or any existing RPC's behavior.

alter table public.tournaments add column if not exists is_public boolean not null default false;

create index if not exists tournaments_is_public_idx on public.tournaments (is_public);
create index if not exists tournaments_name_lower_idx on public.tournaments (lower(name));
create index if not exists tournaments_location_lower_idx on public.tournaments (lower(location));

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

grant execute on function public.search_public_tournaments(text) to anon, authenticated;

-- Column-level grant hardening (see note above). Revoking table-wide
-- SELECT and re-granting only the safe columns means access_password_hash
-- and owner_secret_hash become completely unselectable by anon/
-- authenticated — not filtered by RLS, outright absent from their
-- privileges — while every existing read the app actually performs
-- (tournament name/description/location/dates/status/is_public/
-- timestamps) keeps working unchanged.
revoke select on public.tournaments from anon, authenticated;
grant select (id, code, name, description, location, start_date, end_date, status, is_public, created_at, updated_at)
  on public.tournaments to anon, authenticated;
