-- =====================================================================
-- TourneyHQ — 0007: discovery search matches the typed text literally
-- =====================================================================
-- 0003's search_public_tournaments() built its pattern with ILIKE, so a
-- visitor's `%` or `_` acted as SQL wildcards (searching "_" or "%" listed
-- every public tournament; "100%" behaved unpredictably) and the query length
-- was unbounded. Neither leaks anything — `is_public = true` is hardcoded —
-- but it is incorrect behaviour for a name/city search box.
--
-- This replaces the function (same name, same signature, same return columns,
-- same grants) so the match is a plain, case-insensitive SUBSTRING test with no
-- pattern syntax at all, and the term is capped at 100 characters. Partial
-- matching on tournament name and city/location is unchanged:
--   "raj" -> Rajkot Open, "hmed" -> Ahmedabad (location), "champ" -> Championship.
-- 0001–0006 are not modified. Idempotent.
-- =====================================================================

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
