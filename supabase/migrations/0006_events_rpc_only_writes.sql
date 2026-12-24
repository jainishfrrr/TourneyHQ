-- =====================================================================
-- TourneyHQ — 0006: events are writable ONLY through the RPCs
-- =====================================================================
-- Security fix. 0001 granted `all` on public.events to `authenticated` and an
-- RLS policy (events_write_members) letting any OPERATOR or OWNER write rows
-- directly. The owner-only rules for finalized results (0004's guard inside
-- save_event), the optimistic-lock version check, and the audit log all live
-- inside the SECURITY DEFINER RPCs — so a hand-crafted PostgREST
-- `PATCH /events` by an operator skipped every one of them: it could rewrite
-- or reopen finalized results, bump the version lock, delete an event, or
-- forge a new one.
--
-- The app never writes events directly (cloudStore only SELECTs them; writes
-- go through save_event / create_event / delete_event, which are SECURITY
-- DEFINER and therefore unaffected by this revoke). So the fix is to remove
-- the direct write path entirely:
--
--   * revoke insert/update/delete on events from authenticated (and anon)
--   * drop the events_write_members policy (defence in depth — with no grant
--     it can never match, and leaving a permissive write policy around invites
--     a future re-grant to silently re-open the hole)
--
-- Public READ access to events is unchanged (public draws/results/live pages).
-- Idempotent; 0001–0005 are not modified.
-- =====================================================================

revoke insert, update, delete on public.events from authenticated, anon;
drop policy if exists events_write_members on public.events;
