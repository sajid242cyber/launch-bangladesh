-- Launch Bangladesh — fix: submitted launches never reached the Super Admin.
-- Run ONCE in the Supabase SQL Editor. Safe to re-run (idempotent).
--
-- Root cause: the bookings/reviews RLS policies subqueried
-- lb_company_launches.owner_email, but the security hardening revoked
-- SELECT on that private column from anon/authenticated. Every signed-in
-- user's bookings query then failed with 42501 (permission denied), the
-- app's whole state load failed with it, and every dashboard — Super
-- Admin Launch Verification included — rendered empty even though the
-- company's launch had been submitted successfully.
--
-- Fix: a security-definer helper answers "does the signed-in account own
-- this launch?" without exposing owner_email, and the three policies use
-- it instead of the direct subquery. No data is changed; no column
-- becomes readable; privacy hardening stays exactly as it was.

create or replace function public.lb_owns_launch(p_launch_id bigint)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from public.lb_company_launches l
    where l.id = p_launch_id
      and lower(l.owner_email) = public.lb_current_email()
      and public.lb_current_email() <> ''
  );
$$;

revoke execute on function public.lb_owns_launch(bigint) from public, anon;
grant execute on function public.lb_owns_launch(bigint) to authenticated;

drop policy if exists "bookings read scoped" on public.lb_bookings;
create policy "bookings read scoped" on public.lb_bookings
  for select to authenticated
  using (
    public.is_launch_admin()
    or (passenger_email <> '' and lower(passenger_email) = public.lb_current_email())
    or public.lb_owns_launch(company_launch_id)
  );

drop policy if exists "bookings update scoped" on public.lb_bookings;
create policy "bookings update scoped" on public.lb_bookings
  for update to authenticated
  using (
    public.is_launch_admin()
    or (passenger_email <> '' and lower(passenger_email) = public.lb_current_email())
    or public.lb_owns_launch(company_launch_id)
  )
  with check (true);  -- state machine enforced by lb_guard_booking

drop policy if exists "reviews delete admin or owning company" on public.lb_reviews;
create policy "reviews delete admin or owning company" on public.lb_reviews
  for delete to authenticated
  using (
    public.is_launch_admin()
    or (public.lb_owns_launch(company_launch_id)
        and public.lb_is_approved_company())
  );
