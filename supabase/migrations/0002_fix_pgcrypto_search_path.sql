-- =====================================================================
-- TourneyHQ — 0002: fix pgcrypto resolution on real Supabase projects
-- =====================================================================
-- Root cause: Supabase projects pre-install pgcrypto into the `extensions`
-- schema, not `public`. 0001_init.sql's password/code-generation functions
-- were pinned to `search_path = public` only, so crypt()/gen_salt()/
-- gen_random_bytes() couldn't be found on a real project even though they
-- worked in local testing (where pgcrypto happened to end up in `public`).
--
-- This is an incremental patch, not a re-run of 0001: your tables already
-- exist (create table is deliberately not idempotent, so re-running
-- 0001_init.sql in full would fail with "relation already exists" and
-- should NOT be attempted). Everything below is either idempotent
-- (`create schema/extension if not exists`) or a `create or replace
-- function` — safe to run as many times as you like, changes no table,
-- no data, no RLS policy, and no grant.
--
-- 0001_init.sql has also been updated in place so a *fresh* project created
-- from it going forward has this fix from the start; this file is what
-- brings an already-migrated project up to date.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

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

create or replace function public.change_tournament_password(p_tournament_id uuid, p_new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_owner(p_tournament_id) then raise exception 'Only the owner can change the password.'; end if;
  if length(coalesce(p_new_password, '')) < 4 then raise exception 'Password must be at least 4 characters.'; end if;
  update public.tournaments set access_password_hash = crypt(p_new_password, gen_salt('bf', 10)) where id = p_tournament_id;
  insert into public.tournament_audit_log (tournament_id, actor, action) values (p_tournament_id, auth.uid(), 'password_changed');
end;
$$;
