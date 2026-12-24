-- =====================================================================
-- TourneyHQ — READ-ONLY "which migrations are applied?" check
-- Paste into the Supabase SQL editor of the target project and run it
-- BEFORE applying anything. It only SELECTs from catalogs; it changes nothing.
-- Each row is a fingerprint of one migration. applied = true means the
-- fingerprint is present. Apply only the migrations whose rows are false,
-- in numeric order. Never re-run 0001 on a project that already has data.
-- =====================================================================
select * from (values
  ('0001_init',
     to_regclass('public.tournaments') is not null
     and to_regclass('public.events') is not null
     and to_regclass('public.tournament_members') is not null
     and to_regclass('public.tournament_audit_log') is not null
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='save_event')),
  ('0002_fix_pgcrypto_search_path',
     exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
             where n.nspname='public' and p.proname='create_tournament'
               and pg_get_functiondef(p.oid) ilike '%extensions%')),
  ('0003_public_discovery',
     exists (select 1 from information_schema.columns where table_schema='public' and table_name='tournaments' and column_name='is_public')
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='search_public_tournaments')),
  ('0004_owner_security',
     to_regclass('public.tournament_deletion_log') is not null
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='delete_tournament')),
  ('0005_reason_validation',
     exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
             where n.nspname='public' and p.proname='delete_tournament'
               and pg_get_functiondef(p.oid) ilike '%Reason is too long%')),
  ('0006_events_rpc_only_writes',
     coalesce((select not has_table_privilege('authenticated','public.events','INSERT')
                      and not has_table_privilege('authenticated','public.events','UPDATE')
                      and not has_table_privilege('authenticated','public.events','DELETE')
                where to_regclass('public.events') is not null), false)
     and not exists (select 1 from pg_policies where schemaname='public' and tablename='events' and policyname='events_write_members')),
  ('0007_discovery_literal_search',
     exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
             where n.nspname='public' and p.proname='search_public_tournaments'
               and pg_get_functiondef(p.oid) ilike '%strpos%')),
  ('0008_atomic_tournament_creation',
     exists (select 1 from information_schema.columns where table_schema='public' and table_name='tournaments' and column_name='is_public')
     and exists (select 1 from information_schema.columns where table_schema='public' and table_name='tournaments' and column_name='client_request_id')
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='create_tournament_with_events'))
) as t(migration, applied)
order by migration;

-- Extra safety checks (read-only):
select 'search_public_tournaments overloads (expect 1)' as check, count(*) as value
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname='search_public_tournaments';
select 'anon can read '||col||' (expect false)' as check,
       has_column_privilege('anon','public.tournaments',col,'SELECT') as value
  from (values ('access_password_hash'),('owner_secret_hash')) v(col)
 where to_regclass('public.tournaments') is not null
union all
select 'RLS enabled on '||c.relname, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in ('tournaments','events','tournament_members','tournament_audit_log','tournament_deletion_log');
