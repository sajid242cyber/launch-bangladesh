-- Launch Bangladesh — Supabase setup (run once in the SQL Editor).
-- Safe to re-run: every statement is idempotent, and it also works when
-- public.profiles already exists from an earlier run. Ordering matters:
-- ALL tables are created first, because SQL-language functions are
-- validated at creation time and fail if a table they reference (e.g.
-- lb_company_applications) does not exist yet.
--
-- Creates: profiles (roles + company approval), all lb_* platform tables,
-- Row Level Security, guard triggers, privacy RPCs (ticket QR status,
-- seat availability, public/company/admin reviews) and the public
-- launch-photos storage bucket.
--
-- Security model:
--   * The Super Admin is exactly one email (see is_launch_admin below).
--   * A company account stays "pending" and cannot publish anything until
--     the Super Admin approves it; each launch then stays
--     "pending_verification" until the Super Admin activates it.
--   * Passengers see only their own tickets/favorites/notifications.
--   * Companies see only their own launches/tickets; passenger mobile
--     numbers on reviews/complaints are visible to the Super Admin only.
--   * Ticket QR verification returns ONLY the status word.
--   * Double-booking a seat/sofa/cabin room or reusing a Transaction ID
--     is blocked by unique indexes in the database itself.
-- No secret/service-role key is used anywhere; the frontend uses only the
-- publishable (anon) key and RLS does the enforcement.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'passenger'
    check (role in ('passenger', 'company', 'admin')),
  company_name text not null default '',
  company_status text not null default 'pending'
    check (company_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If profiles already exists from an earlier partial run, make sure every
-- column this setup relies on is present (no-op on a fresh table).
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists role text not null default 'passenger'
  check (role in ('passenger', 'company', 'admin'));
alter table public.profiles add column if not exists company_name text not null default '';
alter table public.profiles add column if not exists company_status text not null default 'pending'
  check (company_status in ('pending', 'approved', 'rejected'));
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

alter table public.profiles enable row level security;

-- ------------------------------------------------------------------- tables
create table if not exists public.lb_company_launches (
  id bigint generated always as identity primary key,
  company_name text not null default '',
  owner_email text not null default '',
  name text not null,
  route_from text not null,
  route_to text not null,
  departure_time text not null,
  arrive_time text not null default '',
  journey_date date,
  route_board text not null default '',
  stops jsonb not null default '[]'::jsonb,
  deck_fare integer not null default 0,
  ac_cabin_fare integer not null default 0,
  non_ac_cabin_fare integer not null default 0,
  description text not null default '',
  capacity integer not null default 0,
  inventory jsonb not null default '{}'::jsonb,
  facilities jsonb not null default '[]'::jsonb,
  photos jsonb not null default '{}'::jsonb,
  contact_mobile text not null default '',
  contact_email text not null default '',
  payment jsonb not null default '{}'::jsonb,
  featured_rank integer,
  delayed_departure_time text,
  delay_note text not null default '',
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'active', 'suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.lb_bookings (
  id bigint generated always as identity primary key,
  ref text not null unique,
  launch_id text not null,
  launch_name text not null,
  company_name text not null,
  from_port text not null,
  to_port text not null,
  journey_date date not null,
  departure_time text not null,
  cabin_category text not null,
  passengers integer not null default 1 check (passengers between 1 and 20),
  passenger_name text not null,
  passenger_email text not null default '',
  passenger_phone text not null,
  fare_bdt integer not null check (fare_bdt >= 0),
  payment_method text not null
    check (payment_method in ('bkash', 'nagad', 'rocket', 'bank', 'cod')),
  payment_destination text not null default '',
  transaction_id text,
  sender_number text,
  payment_status text not null default 'pending_verification'
    check (payment_status in
      ('sandbox_paid', 'pending', 'pending_verification', 'verified', 'rejected', 'refunded')),
  status text not null default 'confirmed'
    check (status in ('confirmed', 'cancelled', 'completed')),
  ticket_code text not null,
  verified_by text check (verified_by in ('super_admin', 'company')),
  company_launch_id bigint references public.lb_company_launches(id) on delete set null,
  seat_labels text not null default '',
  cabin_room text,
  launch_contact_mobile text not null default '',
  launch_contact_email text not null default '',
  created_at timestamptz not null default now()
);

-- One Transaction ID can pay for exactly one ticket, ever.
create unique index if not exists lb_bookings_transaction_id_unique
  on public.lb_bookings (transaction_id)
  where transaction_id is not null and transaction_id <> '';

-- A cabin room can be sold once per launch per date.
create unique index if not exists lb_bookings_cabin_room_unique
  on public.lb_bookings (launch_id, journey_date, cabin_room)
  where status = 'confirmed' and cabin_room is not null and cabin_room <> '';

-- Deck/legacy duplicate guard (seat & cabin bookings have their own).
create unique index if not exists lb_bookings_duplicate_guard
  on public.lb_bookings (launch_id, journey_date, cabin_category, passenger_phone)
  where status = 'confirmed' and seat_labels = ''
    and (cabin_room is null or cabin_room = '');

-- Individual seat/sofa labels, for double-booking prevention.
create table if not exists public.lb_booking_seats (
  booking_id bigint not null references public.lb_bookings(id) on delete cascade,
  launch_id text not null,
  journey_date date not null,
  seat_label text not null,
  primary key (launch_id, journey_date, seat_label)
);

create table if not exists public.lb_favorites (
  id bigint generated always as identity primary key,
  route_key text not null,
  user_email text not null default '',
  from_port text not null,
  to_port text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.lb_notifications (
  id bigint generated always as identity primary key,
  kind text not null,
  user_email text not null default '',  -- '' = Super Admin inbox
  title text not null,
  body text not null,
  title_bn text not null default '',
  body_bn text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.lb_company_applications (
  id bigint generated always as identity primary key,
  company_name text not null,
  contact_email text not null,
  fleet_size integer not null default 1,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.lb_reviews (
  id bigint generated always as identity primary key,
  launch_name text not null,
  author text not null,
  rating integer not null default 0,
  body text not null,
  kind text not null default 'review' check (kind in ('review', 'complaint')),
  company_launch_id bigint references public.lb_company_launches(id) on delete set null,
  launch_id text not null default '',
  company_name text not null default '',
  -- Private: visible to the Super Admin only (see RPCs below).
  passenger_phone text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.lb_user_profiles (
  email text primary key,
  name text not null default '',
  phone text not null default '',
  home_port text not null default 'Dhaka (Sadarghat)',
  language text not null default 'en' check (language in ('en', 'bn')),
  notify_booking boolean not null default true,
  notify_delay boolean not null default true,
  notify_promo boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.lb_audit_logs (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  target text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- helper functions
-- Created only after every table above exists (see header note).
create or replace function public.is_launch_admin()
returns boolean language sql stable security definer
set search_path = public as $$
  select coalesce(
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'sajid242-15-137@diu.edu.bd',
    false);
$$;

create or replace function public.lb_current_email()
returns text language sql stable security definer
set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.lb_is_approved_company()
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'company'
      and p.company_status = 'approved'
  ) or exists (
    select 1 from public.lb_company_applications a
    where lower(a.contact_email) = public.lb_current_email()
      and a.status = 'approved'
  );
$$;


-- True when the signed-in account owns the given launch. Security definer
-- on purpose: policies on OTHER tables (bookings, reviews) must not
-- subquery lb_company_launches.owner_email directly, because that column
-- is not selectable by anon/authenticated (column privileges below) and
-- the subquery then fails with 42501 for every signed-in user — which
-- blanked every dashboard (admin never saw submitted launches).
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

-- ------------------------------------------------- profiles policies + trigger
drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_launch_admin());

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update"
  on public.profiles for update to authenticated
  using (public.is_launch_admin())
  with check (public.is_launch_admin());

create or replace function public.handle_new_launch_user()
returns trigger language plpgsql security definer
set search_path = public as $$
declare v_role text;
begin
  if lower(new.email) = 'sajid242-15-137@diu.edu.bd' then
    v_role := 'admin';
  elsif coalesce(new.raw_user_meta_data ->> 'role', '') = 'company' then
    v_role := 'company';
  else
    v_role := 'passenger';
  end if;
  insert into public.profiles
    (id, email, full_name, role, company_name, company_status)
  values (
    new.id, lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    v_role,
    case when v_role = 'company'
      then coalesce(new.raw_user_meta_data ->> 'company_name', '')
      else '' end,
    case when v_role = 'company' then 'pending' else 'approved' end
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_launch on auth.users;
create trigger on_auth_user_created_launch
  after insert on auth.users
  for each row execute function public.handle_new_launch_user();

insert into public.profiles
  (id, email, full_name, role, company_name, company_status)
select
  u.id, lower(u.email),
  coalesce(u.raw_user_meta_data ->> 'full_name', ''),
  case
    when lower(u.email) = 'sajid242-15-137@diu.edu.bd' then 'admin'
    when coalesce(u.raw_user_meta_data ->> 'role', '') = 'company' then 'company'
    else 'passenger' end,
  case when coalesce(u.raw_user_meta_data ->> 'role', '') = 'company'
    then coalesce(u.raw_user_meta_data ->> 'company_name', '')
    else '' end,
  case when coalesce(u.raw_user_meta_data ->> 'role', '') = 'company'
    and lower(u.email) <> 'sajid242-15-137@diu.edu.bd'
    then 'pending' else 'approved' end
from auth.users u
on conflict (id) do nothing;

-- If the Super Admin's profile row already existed (earlier partial run),
-- make sure it carries the admin role.
update public.profiles
set role = 'admin', company_status = 'approved'
where lower(email) = 'sajid242-15-137@diu.edu.bd'
  and (role <> 'admin' or company_status <> 'approved');

-- ------------------------------------------------------------- guard triggers
-- A company can never activate its own launch, feature itself, or hand a
-- launch to another owner; only the Super Admin can.
create or replace function public.lb_guard_launch()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if not public.is_launch_admin() then
    if tg_op = 'INSERT' then
      new.status := 'pending_verification';
      new.featured_rank := null;
      new.owner_email := public.lb_current_email();
    else
      if new.status = 'active' and old.status <> 'active' then
        raise exception 'Only a Super Admin can verify and activate a launch.';
      end if;
      new.featured_rank := old.featured_rank;
      new.owner_email := old.owner_email;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists lb_guard_launch_trg on public.lb_company_launches;
create trigger lb_guard_launch_trg
  before insert or update on public.lb_company_launches
  for each row execute function public.lb_guard_launch();

-- Booking state machine: passengers may only cancel their own ticket;
-- payment decisions belong to the owning company / Super Admin and are
-- final once made.
create or replace function public.lb_guard_booking()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_owner text;
begin
  if tg_op = 'INSERT' then
    new.payment_status := 'pending_verification';
    new.status := 'confirmed';
    new.verified_by := null;
    if public.lb_current_email() <> '' then
      new.passenger_email := public.lb_current_email();
    end if;
    return new;
  end if;
  if public.is_launch_admin() then
    return new;
  end if;
  select lower(owner_email) into v_owner
    from public.lb_company_launches where id = old.company_launch_id;
  if v_owner is not null and v_owner = public.lb_current_email()
     and public.lb_is_approved_company() then
    -- Owning company: may only decide a still-pending ticket.
    if old.payment_status <> 'pending_verification' or old.status = 'cancelled' then
      raise exception 'This ticket was already decided.';
    end if;
    new.verified_by := 'company';
    return new;
  end if;
  if lower(old.passenger_email) = public.lb_current_email()
     and public.lb_current_email() <> '' then
    -- Passenger: cancellation only, nothing else may change.
    if new.status = 'cancelled' and new.payment_status = 'refunded'
       and new.fare_bdt = old.fare_bdt
       and new.transaction_id is not distinct from old.transaction_id then
      return new;
    end if;
    raise exception 'Passengers can only cancel their own booking.';
  end if;
  raise exception 'This booking belongs to another account.';
end;
$$;

drop trigger if exists lb_guard_booking_trg on public.lb_bookings;
create trigger lb_guard_booking_trg
  before insert or update on public.lb_bookings
  for each row execute function public.lb_guard_booking();

-- Expand seat labels into lb_booking_seats (unique index blocks doubles);
-- cancelling a booking frees its seats.
create or replace function public.lb_sync_booking_seats()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.lb_booking_seats where booking_id = old.id;
  end if;
  if new.status = 'confirmed' and new.seat_labels <> '' then
    insert into public.lb_booking_seats
      (booking_id, launch_id, journey_date, seat_label)
    select new.id, new.launch_id, new.journey_date, trim(x)
    from unnest(string_to_array(new.seat_labels, ',')) as x
    where trim(x) <> '';
  end if;
  return new;
end;
$$;

drop trigger if exists lb_sync_booking_seats_trg on public.lb_bookings;
create trigger lb_sync_booking_seats_trg
  after insert or update of status, seat_labels on public.lb_bookings
  for each row execute function public.lb_sync_booking_seats();

-- ---------------------------------------------------------------------- RLS
alter table public.lb_company_launches enable row level security;
alter table public.lb_bookings enable row level security;
alter table public.lb_booking_seats enable row level security;
alter table public.lb_favorites enable row level security;
alter table public.lb_notifications enable row level security;
alter table public.lb_company_applications enable row level security;
alter table public.lb_reviews enable row level security;
alter table public.lb_user_profiles enable row level security;
alter table public.lb_audit_logs enable row level security;

-- Launches: active ones are public; pending/suspended only owner + admin.
-- (Contact mobile/email columns are blanked client-side for non-owners;
-- they are also printed on the passenger's own ticket after booking.)
drop policy if exists "launches read" on public.lb_company_launches;
create policy "launches read" on public.lb_company_launches
  for select to anon, authenticated
  using (
    status = 'active'
    or public.is_launch_admin()
    or lower(owner_email) = public.lb_current_email()
  );

drop policy if exists "launches insert approved company" on public.lb_company_launches;
create policy "launches insert approved company" on public.lb_company_launches
  for insert to authenticated
  with check (public.is_launch_admin() or public.lb_is_approved_company());

drop policy if exists "launches update owner or admin" on public.lb_company_launches;
create policy "launches update owner or admin" on public.lb_company_launches
  for update to authenticated
  using (
    public.is_launch_admin()
    or (lower(owner_email) = public.lb_current_email()
        and public.lb_is_approved_company())
  )
  with check (
    public.is_launch_admin()
    or (lower(owner_email) = public.lb_current_email()
        and public.lb_is_approved_company())
  );

drop policy if exists "launches delete owner or admin" on public.lb_company_launches;
create policy "launches delete owner or admin" on public.lb_company_launches
  for delete to authenticated
  using (
    public.is_launch_admin()
    or (lower(owner_email) = public.lb_current_email()
        and public.lb_is_approved_company())
  );

-- Bookings: passenger own, owning company, admin. Guests may book
-- (passenger_email stays empty; the ticket is shown once at checkout).
drop policy if exists "bookings read scoped" on public.lb_bookings;
create policy "bookings read scoped" on public.lb_bookings
  for select to authenticated
  using (
    public.is_launch_admin()
    or (passenger_email <> '' and lower(passenger_email) = public.lb_current_email())
    or public.lb_owns_launch(company_launch_id)
  );

drop policy if exists "bookings insert" on public.lb_bookings;
create policy "bookings insert" on public.lb_bookings
  for insert to anon, authenticated
  with check (
    exists (
      select 1 from public.lb_company_launches l
      where l.id = company_launch_id and l.status = 'active'
    )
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

-- Seat rows are internal (availability RPC reads them); no direct access.
-- (RLS on with no policies = deny all for anon/authenticated.)

drop policy if exists "favorites own" on public.lb_favorites;
create policy "favorites own" on public.lb_favorites
  for all to authenticated
  using (lower(user_email) = public.lb_current_email())
  with check (lower(user_email) = public.lb_current_email());

drop policy if exists "notifications read own or admin" on public.lb_notifications;
create policy "notifications read own or admin" on public.lb_notifications
  for select to authenticated
  using (
    public.is_launch_admin()
    or (user_email <> '' and lower(user_email) = public.lb_current_email())
  );

drop policy if exists "notifications insert" on public.lb_notifications;
create policy "notifications insert" on public.lb_notifications
  for insert to anon, authenticated
  with check (true);

drop policy if exists "notifications update own or admin" on public.lb_notifications;
create policy "notifications update own or admin" on public.lb_notifications
  for update to authenticated
  using (
    public.is_launch_admin()
    or (user_email <> '' and lower(user_email) = public.lb_current_email())
  )
  with check (true);

drop policy if exists "applications read own or admin" on public.lb_company_applications;
create policy "applications read own or admin" on public.lb_company_applications
  for select to authenticated
  using (
    public.is_launch_admin()
    or lower(contact_email) = public.lb_current_email()
  );

drop policy if exists "applications insert company" on public.lb_company_applications;
create policy "applications insert company" on public.lb_company_applications
  for insert to authenticated
  with check (
    public.is_launch_admin()
    or lower(contact_email) = public.lb_current_email()
  );

drop policy if exists "applications admin decide" on public.lb_company_applications;
create policy "applications admin decide" on public.lb_company_applications
  for update to authenticated
  using (public.is_launch_admin())
  with check (public.is_launch_admin());

-- Reviews table itself: admin read; company delete own; everyone else goes
-- through the RPCs so passenger_phone can never leak to a company/public.
drop policy if exists "reviews admin read" on public.lb_reviews;
create policy "reviews admin read" on public.lb_reviews
  for select to authenticated
  using (public.is_launch_admin());

drop policy if exists "reviews delete admin or owning company" on public.lb_reviews;
create policy "reviews delete admin or owning company" on public.lb_reviews
  for delete to authenticated
  using (
    public.is_launch_admin()
    or (public.lb_owns_launch(company_launch_id)
        and public.lb_is_approved_company())
  );

drop policy if exists "user profiles own" on public.lb_user_profiles;
create policy "user profiles own" on public.lb_user_profiles
  for all to authenticated
  using (lower(email) = public.lb_current_email() or public.is_launch_admin())
  with check (lower(email) = public.lb_current_email() or public.is_launch_admin());

drop policy if exists "audit insert" on public.lb_audit_logs;
create policy "audit insert" on public.lb_audit_logs
  for insert to anon, authenticated
  with check (true);

drop policy if exists "audit admin read" on public.lb_audit_logs;
create policy "audit admin read" on public.lb_audit_logs
  for select to authenticated
  using (public.is_launch_admin());

-- --------------------------------------------------------------------- RPCs
-- Ticket QR verification: ONLY the status word, never passenger data.
create or replace function public.lb_verify_ticket(p_ref text, p_ticket_code text)
returns text language sql stable security definer
set search_path = public as $$
  select case
    when b.payment_status = 'rejected' then 'Rejected'
    when b.status = 'cancelled' then 'Cancelled'
    when b.payment_status in ('verified', 'sandbox_paid') then 'Verified'
    else 'Pending'
  end
  from public.lb_bookings b
  where b.ref = upper(trim(p_ref))
    and b.ticket_code = upper(trim(p_ticket_code))
  limit 1;
$$;

-- Public availability: sold seats/rooms + counts, no personal data.
create or replace function public.lb_availability(p_launch_id text, p_journey_date date)
returns table (
  sold_seats text[], sold_rooms jsonb,
  deck_sold integer, booked_passengers integer
) language sql stable security definer
set search_path = public as $$
  select
    coalesce((select array_agg(seat_label) from public.lb_booking_seats
              where launch_id = p_launch_id and journey_date = p_journey_date),
             '{}'::text[]),
    coalesce((select jsonb_agg(jsonb_build_object(
                'category', cabin_category, 'room', cabin_room))
              from public.lb_bookings
              where launch_id = p_launch_id and journey_date = p_journey_date
                and status = 'confirmed'
                and cabin_room is not null and cabin_room <> ''),
             '[]'::jsonb),
    coalesce((select sum(passengers)::integer from public.lb_bookings
              where launch_id = p_launch_id and journey_date = p_journey_date
                and status = 'confirmed'
                and cabin_category in ('Deck Ticket', 'Deck Seat')), 0),
    coalesce((select sum(passengers)::integer from public.lb_bookings
              where launch_id = p_launch_id and journey_date = p_journey_date
                and status = 'confirmed'), 0);
$$;

-- Public reviews: no complaints, no mobile numbers.
create or replace function public.lb_public_reviews()
returns table (
  id bigint, launch_name text, author text, rating integer,
  body text, created_at timestamptz, kind text, company_name text
) language sql stable security definer
set search_path = public as $$
  select id, launch_name, author, rating, body, created_at, kind, company_name
  from public.lb_reviews
  where kind = 'review'
  order by id desc
  limit 100;
$$;

-- Company reviews: own launches only, name only — never the mobile.
create or replace function public.lb_company_reviews()
returns table (
  id bigint, launch_name text, author text, kind text,
  rating integer, body text, created_at timestamptz
) language sql stable security definer
set search_path = public as $$
  select r.id, r.launch_name, r.author, r.kind, r.rating, r.body, r.created_at
  from public.lb_reviews r
  join public.lb_company_launches l on l.id = r.company_launch_id
  where lower(l.owner_email) = public.lb_current_email()
    and public.lb_is_approved_company()
  order by r.id desc
  limit 200;
$$;

-- Admin reviews: everything, with passenger name + mobile.
create or replace function public.lb_admin_reviews()
returns table (
  id bigint, launch_name text, company_name text, author text,
  passenger_phone text, kind text, rating integer, body text,
  created_at timestamptz
) language sql stable security definer
set search_path = public as $$
  select id, launch_name, company_name, author, passenger_phone,
         kind, rating, body, created_at
  from public.lb_reviews
  where public.is_launch_admin()
  order by id desc
  limit 200;
$$;

-- Write a review/complaint against a currently active launch.
create or replace function public.lb_add_review(
  p_company_launch_id bigint, p_author text, p_passenger_phone text,
  p_kind text, p_rating integer, p_body text
) returns bigint language plpgsql security definer
set search_path = public as $$
declare
  v_launch public.lb_company_launches%rowtype;
  v_id bigint;
begin
  select * into v_launch from public.lb_company_launches
  where id = p_company_launch_id;
  if not found or v_launch.status <> 'active' then
    raise exception 'That launch is not currently active. Choose a launch from the active list.';
  end if;
  insert into public.lb_reviews
    (launch_name, author, rating, body, kind, company_launch_id,
     launch_id, company_name, passenger_phone)
  values (
    v_launch.name, p_author,
    case when p_kind = 'review' then p_rating else 0 end,
    p_body, p_kind, p_company_launch_id,
    'company-' || p_company_launch_id::text,
    v_launch.company_name, p_passenger_phone
  ) returning id into v_id;
  return v_id;
end;
$$;

grant execute on function public.lb_verify_ticket(text, text) to anon, authenticated;
grant execute on function public.lb_availability(text, date) to anon, authenticated;
grant execute on function public.lb_public_reviews() to anon, authenticated;
grant execute on function public.lb_company_reviews() to authenticated;
grant execute on function public.lb_admin_reviews() to authenticated;
grant execute on function public.lb_add_review(bigint, text, text, text, integer, text)
  to anon, authenticated;

-- ------------------------------------------------------------- photo storage
insert into storage.buckets (id, name, public)
values ('launch-photos', 'launch-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "launch photos public read" on storage.objects;
create policy "launch photos public read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'launch-photos');

-- A company uploads only inside its own uid folder; 5 MB image limit is
-- enforced in the client and by the bucket settings below.
drop policy if exists "launch photos own write" on storage.objects;
create policy "launch photos own write" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'launch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.lb_is_approved_company()
  );

drop policy if exists "launch photos own update" on storage.objects;
create policy "launch photos own update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'launch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "launch photos own delete" on storage.objects;
create policy "launch photos own delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'launch-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text
         or public.is_launch_admin())
  );

update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'launch-photos';

-- =====================================================================
-- SECURITY HARDENING (2027-01-01) — safe to re-run, idempotent.
-- Run this whole file once in the Supabase SQL Editor (or re-run the
-- full setup.sql, which ends with this same section).
--
-- What it closes:
--  1. A company could insert its own application already "approved"
--     and self-approve. Applications now always start pending unless
--     the Super Admin creates them.
--  2. Ticket fare / seat / room / payment destination were trusted
--     from the browser. The database now re-derives the fare from the
--     launch inventory, validates seats/rooms/capacity/deck count,
--     the payment number + method tick, TrxID/sender formats, the
--     route segment and the journey date, and generates the ticket
--     reference + code server-side.
--  3. Launch contact mobile/email and the owner account email were
--     readable by anyone through the public launches table (only
--     blanked in the UI). Column privileges now hide them; only the
--     owning company / Super Admin can read them (lb_launch_private),
--     and passengers get the contact on their own ticket only.
--  4. Anyone could insert fake notifications / audit rows. Direct
--     inserts are revoked; notifications and audit entries are now
--     generated by database triggers from real events only.
--  5. Booking updates are frozen except the allowed decisions
--     (company verify/reject, passenger cancel); notification rows
--     can only be marked read.
--  6. Reviews require login, are length/rating checked and rate
--     limited; bookings are rate limited per phone/email; TrxID
--     uniqueness is case-insensitive; photo URLs must point at the
--     launch-photos bucket; TRUNCATE/REFERENCES/TRIGGER privileges
--     are revoked from anon/authenticated.
-- =====================================================================

-- ---------------------------------------------------------- applications
create or replace function public.lb_guard_application()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'INSERT' and not public.is_launch_admin() then
    new.status := 'pending';
    new.contact_email := public.lb_current_email();
  end if;
  new.company_name := left(trim(new.company_name), 120);
  new.fleet_size := least(greatest(coalesce(new.fleet_size, 1), 1), 1000);
  return new;
end;
$$;
drop trigger if exists lb_guard_application_trg on public.lb_company_applications;
create trigger lb_guard_application_trg
  before insert or update on public.lb_company_applications
  for each row execute function public.lb_guard_application();

drop policy if exists "applications insert company" on public.lb_company_applications;
create policy "applications insert company" on public.lb_company_applications
  for insert to authenticated
  with check (
    public.is_launch_admin()
    or (lower(contact_email) = public.lb_current_email() and status = 'pending')
  );

-- ------------------------------------------------- launch private columns
-- Hide contact + owner email at the column-privilege level. RLS still
-- decides which rows are visible; these columns are simply not
-- selectable by anon/authenticated at all.
revoke select on public.lb_company_launches from anon, authenticated;
grant select (
  id, company_name, name, route_from, route_to, departure_time,
  arrive_time, journey_date, route_board, stops, deck_fare,
  ac_cabin_fare, non_ac_cabin_fare, description, capacity, inventory,
  facilities, photos, payment, featured_rank, delayed_departure_time,
  delay_note, status, created_at
) on public.lb_company_launches to anon, authenticated;

create or replace function public.lb_launch_private()
returns table (
  id bigint, owner_email text, contact_mobile text, contact_email text
) language sql stable security definer
set search_path = public as $$
  select l.id, l.owner_email, l.contact_mobile, l.contact_email
  from public.lb_company_launches l
  where public.is_launch_admin()
     or lower(l.owner_email) = public.lb_current_email();
$$;
grant execute on function public.lb_launch_private() to authenticated;

-- Launch content sanity: bounded sizes, real contact formats, photo
-- URLs only from our own storage bucket.
create or replace function public.lb_guard_launch_content()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_key text;
  v_val text;
begin
  if length(trim(new.name)) < 2 or length(new.name) > 120 then
    raise exception 'Launch name must be 2-120 characters.';
  end if;
  if length(new.route_from) > 120 or length(new.route_to) > 120
     or length(coalesce(new.route_board, '')) > 200
     or length(coalesce(new.description, '')) > 4000
     or length(coalesce(new.company_name, '')) > 120 then
    raise exception 'Launch text fields are too long.';
  end if;
  if new.contact_mobile !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Enter the launch contact mobile number (11 digits, starting 01).';
  end if;
  if new.contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or length(new.contact_email) > 160 then
    raise exception 'Enter the launch contact email address.';
  end if;
  if jsonb_typeof(new.stops) <> 'array' or jsonb_array_length(new.stops) > 9 then
    raise exception 'A launch can list at most 9 intermediate ghats.';
  end if;
  if new.capacity < 0 or new.capacity > 10000
     or new.deck_fare < 0 or new.deck_fare > 1000000
     or new.ac_cabin_fare < 0 or new.ac_cabin_fare > 1000000
     or new.non_ac_cabin_fare < 0 or new.non_ac_cabin_fare > 1000000 then
    raise exception 'Capacity and fares are out of range.';
  end if;
  if coalesce((new.inventory ->> 'deckCount')::integer, 0) > 10000
     or coalesce((new.inventory ->> 'seatTotal')::integer, 0) > 2000
     or coalesce((new.inventory ->> 'sofaTotal')::integer, 0) > 2000 then
    raise exception 'Inventory counts are out of range.';
  end if;
  if jsonb_typeof(coalesce(new.payment -> 'numbers', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(new.payment -> 'numbers', '[]'::jsonb)) > 6 then
    raise exception 'Payment setup is invalid.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(
             coalesce(new.payment -> 'numbers', '[]'::jsonb)) as num
    where coalesce(num ->> 'number', '') !~ '^01[3-9][0-9]{8}$'
       or not (coalesce((num ->> 'bkash')::boolean, false)
               or coalesce((num ->> 'nagad')::boolean, false)
               or coalesce((num ->> 'rocket')::boolean, false))
  ) then
    raise exception 'Each payment number must be 11 digits starting with 01 and tick at least one of bKash / Nagad / Rocket.';
  end if;
  if length(coalesce(new.payment -> 'bank' ->> 'bankName', '')) > 120
     or length(coalesce(new.payment -> 'bank' ->> 'accountName', '')) > 120
     or length(coalesce(new.payment -> 'bank' ->> 'accountNumber', '')) > 40
     or length(coalesce(new.payment -> 'bank' ->> 'branch', '')) > 120 then
    raise exception 'Bank payment details are too long.';
  end if;
  if jsonb_typeof(new.facilities) <> 'array'
     or jsonb_array_length(new.facilities) > 30 then
    raise exception 'Facilities list is invalid.';
  end if;
  if jsonb_typeof(new.photos) = 'object' then
    for v_key, v_val in select key, value from jsonb_each_text(new.photos) loop
      if v_val is not null and v_val <> ''
         and v_val !~ '^https://[a-z0-9.-]+/storage/v1/object/public/launch-photos/' then
        raise exception 'Launch photos must be uploaded to Launch Bangladesh storage.';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists lb_guard_launch_content_trg on public.lb_company_launches;
create trigger lb_guard_launch_content_trg
  before insert or update on public.lb_company_launches
  for each row execute function public.lb_guard_launch_content();

-- ------------------------------------------------------- room range parser
create or replace function public.lb_parse_rooms(p_text text)
returns text[] language plpgsql immutable
set search_path = public as $$
declare
  v_out text[] := '{}';
  v_part text;
  v_m text[];
  v_n integer;
begin
  if p_text is null or trim(p_text) = '' then return v_out; end if;
  foreach v_part in array string_to_array(p_text, ',') loop
    v_part := trim(v_part);
    if v_part = '' then continue; end if;
    v_m := regexp_match(v_part, '^([0-9]+)\s*-\s*([0-9]+)$');
    if v_m is not null then
      for v_n in least(v_m[1]::integer, v_m[2]::integer)
              .. greatest(v_m[1]::integer, v_m[2]::integer) loop
        v_out := v_out || v_n::text;
        if array_length(v_out, 1) >= 500 then return v_out; end if;
      end loop;
    elsif v_part ~ '^[A-Za-z0-9-]+$' then
      v_out := v_out || upper(v_part);
    end if;
  end loop;
  return v_out;
end;
$$;

-- ------------------------------------------------------------ booking guard
-- Replaces the earlier guard: full server-side validation on insert,
-- frozen fields on update.
create or replace function public.lb_guard_booking()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_launch public.lb_company_launches%rowtype;
  v_owner text;
  v_inv jsonb;
  v_has_inv boolean;
  v_expected integer;
  v_labels text[];
  v_label text;
  v_valid text[];
  v_i integer;
  v_per_row integer;
  v_row integer;
  v_letters text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_group_key text;
  v_variant_key text;
  v_variant_label text;
  v_ac boolean;
  v_sleeps integer;
  v_rooms text[];
  v_group jsonb;
  v_variant jsonb;
  v_has_variant_rooms boolean;
  v_fold_key text;
  v_m text[];
  v_seq text[];
  v_times text[];
  v_from_idx integer;
  v_to_idx integer;
  v_booked integer;
  v_deck_sold integer;
  v_recent integer;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if tg_op = 'UPDATE' then
    -- Identity/commercial fields are frozen for everyone; only the
    -- decision fields may move.
    if (to_jsonb(new) - 'payment_status' - 'status' - 'verified_by')
       is distinct from
       (to_jsonb(old) - 'payment_status' - 'status' - 'verified_by') then
      raise exception 'Ticket details cannot be changed after booking.';
    end if;
    if public.is_launch_admin() then
      if old.payment_status <> 'pending_verification'
         and new.payment_status is distinct from old.payment_status
         and not (new.status = 'cancelled' and new.payment_status = 'refunded') then
        raise exception 'This ticket was already decided.';
      end if;
      if new.verified_by is distinct from old.verified_by
         and old.payment_status = 'pending_verification' then
        new.verified_by := 'super_admin';
      end if;
      return new;
    end if;
    select lower(owner_email) into v_owner
      from public.lb_company_launches where id = old.company_launch_id;
    if v_owner is not null and v_owner = public.lb_current_email()
       and public.lb_is_approved_company() then
      if old.payment_status <> 'pending_verification' or old.status = 'cancelled' then
        raise exception 'This ticket was already decided.';
      end if;
      if not (
        (new.payment_status = 'verified' and new.status = 'confirmed')
        or (new.payment_status = 'rejected' and new.status = 'cancelled')
      ) then
        raise exception 'A company can only approve or reject a pending ticket.';
      end if;
      new.verified_by := 'company';
      return new;
    end if;
    if lower(old.passenger_email) = public.lb_current_email()
       and public.lb_current_email() <> '' then
      if new.status = 'cancelled' and new.payment_status = 'refunded'
         and old.status = 'confirmed' then
        return new;
      end if;
      raise exception 'Passengers can only cancel their own booking.';
    end if;
    raise exception 'This booking belongs to another account.';
  end if;

  -- ---------------- INSERT: derive and validate everything server-side
  new.payment_status := 'pending_verification';
  new.status := 'confirmed';
  new.verified_by := null;
  if public.lb_current_email() <> '' then
    new.passenger_email := public.lb_current_email();
  else
    new.passenger_email := '';
  end if;
  new.passenger_name := left(trim(new.passenger_name), 100);
  new.passenger_phone := trim(new.passenger_phone);
  new.transaction_id := nullif(upper(trim(coalesce(new.transaction_id, ''))), '');
  new.sender_number := nullif(trim(coalesce(new.sender_number, '')), '');
  new.seat_labels := upper(trim(coalesce(new.seat_labels, '')));
  new.cabin_room := nullif(upper(trim(coalesce(new.cabin_room, ''))), '');
  new.payment_destination := trim(coalesce(new.payment_destination, ''));

  if length(new.passenger_name) < 2 then
    raise exception 'Enter the passenger name.';
  end if;
  if new.passenger_phone !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Enter an 11-digit mobile number starting with 01.';
  end if;
  if new.passengers < 1 or new.passengers > 20 then
    raise exception 'Passengers must be between 1 and 20.';
  end if;
  if new.company_launch_id is null then
    raise exception 'This launch is not available for booking right now.';
  end if;
  select * into v_launch from public.lb_company_launches
    where id = new.company_launch_id;
  if not found or v_launch.status <> 'active' then
    raise exception 'This launch is not available for booking right now. It may be awaiting verification or suspended.';
  end if;

  -- Rate limit: at most 10 bookings per hour per phone / account.
  select count(*) into v_recent from public.lb_bookings b
    where b.created_at > now() - interval '1 hour'
      and (b.passenger_phone = new.passenger_phone
           or (new.passenger_email <> ''
               and lower(b.passenger_email) = new.passenger_email));
  if v_recent >= 10 then
    raise exception 'Too many bookings in a short time. Please wait a little and try again.';
  end if;

  -- Canonical launch facts (never trust the browser copies).
  new.launch_id := 'company-' || v_launch.id::text;
  new.launch_name := v_launch.name;
  new.company_name := v_launch.company_name;
  new.launch_contact_mobile := v_launch.contact_mobile;
  new.launch_contact_email := v_launch.contact_email;
  if v_launch.journey_date is not null then
    new.journey_date := v_launch.journey_date;
  end if;
  if new.journey_date < v_today or new.journey_date > v_today + 365 then
    raise exception 'Choose a journey date from today onwards.';
  end if;

  -- Route segment must exist in sailing order.
  v_seq := array[v_launch.route_from];
  v_times := array[coalesce(v_launch.delayed_departure_time, v_launch.departure_time)];
  if jsonb_typeof(v_launch.stops) = 'array' then
    select v_seq || coalesce(array_agg(s ->> 'name' order by ord), '{}'),
           v_times || coalesce(array_agg(s ->> 'time' order by ord), '{}')
      into v_seq, v_times
      from jsonb_array_elements(v_launch.stops) with ordinality as t(s, ord);
  end if;
  v_seq := v_seq || v_launch.route_to;
  v_times := v_times || coalesce(v_launch.arrive_time, '');
  v_from_idx := null; v_to_idx := null;
  for v_i in 1 .. array_length(v_seq, 1) loop
    if lower(trim(v_seq[v_i])) = lower(trim(new.from_port)) and v_from_idx is null then
      v_from_idx := v_i;
    end if;
    if lower(trim(v_seq[v_i])) = lower(trim(new.to_port)) and v_to_idx is null then
      v_to_idx := v_i;
    end if;
  end loop;
  if v_from_idx is null or v_to_idx is null or v_from_idx >= v_to_idx then
    raise exception 'Choose a boarding ghat before your destination ghat on this launch route.';
  end if;
  new.from_port := v_seq[v_from_idx];
  new.to_port := v_seq[v_to_idx];
  new.departure_time := coalesce(nullif(v_times[v_from_idx], ''),
                                 v_launch.delayed_departure_time,
                                 v_launch.departure_time);

  -- Payment route must match the company's own setup.
  if new.payment_method = 'cod' then
    if coalesce((v_launch.payment ->> 'cashOnDelivery')::boolean, true) = false then
      raise exception 'Cash on delivery is not switched on for this launch. Please pay online.';
    end if;
    new.transaction_id := null;
    new.sender_number := null;
    new.payment_destination := '';
  elsif new.payment_method = 'bank' then
    if coalesce(v_launch.payment -> 'bank' ->> 'accountNumber', '') = ''
       or trim(v_launch.payment -> 'bank' ->> 'accountNumber')
          <> new.payment_destination then
      raise exception 'Pay to the bank account shown at checkout for this launch.';
    end if;
    if new.transaction_id is null or new.transaction_id !~ '^[A-Z0-9]{8,20}$' then
      raise exception 'Enter the 8-20 character Transaction ID (TrxID) from your payment confirmation.';
    end if;
    if new.sender_number is not null
       and new.sender_number !~ '^01[3-9][0-9]{8}$' then
      raise exception 'Enter the 11-digit mobile number you paid from.';
    end if;
  else
    if not exists (
      select 1 from jsonb_array_elements(
               coalesce(v_launch.payment -> 'numbers', '[]'::jsonb)) as num
      where num ->> 'number' = new.payment_destination
        and coalesce((num ->> new.payment_method)::boolean, false)
    ) then
      raise exception 'Pay to the payment number shown at checkout for this launch, then submit the Transaction ID.';
    end if;
    if new.transaction_id is null or new.transaction_id !~ '^[A-Z0-9]{8,20}$' then
      raise exception 'Enter the 8-20 character Transaction ID (TrxID) from your payment confirmation.';
    end if;
    if new.sender_number is null
       or new.sender_number !~ '^01[3-9][0-9]{8}$' then
      raise exception 'Enter the 11-digit mobile number you paid from.';
    end if;
  end if;

  -- Fare + inventory, re-derived from the launch itself.
  v_inv := coalesce(v_launch.inventory, '{}'::jsonb);
  v_has_inv :=
    coalesce((v_inv ->> 'deckCount')::integer, 0) > 0
    or coalesce((v_inv ->> 'seatTotal')::integer, 0) > 0
    or coalesce((v_inv ->> 'sofaTotal')::integer, 0) > 0
    or coalesce((v_inv ->> 'vipCount')::integer, 0) > 0
    or exists (
      select 1
      from (values ('single'), ('double'), ('family'), ('vip')) as g(k)
      cross join (values ('both'), ('washroom'), ('balcony'), ('neither')) as vr(k)
      where coalesce(trim(v_inv -> g.k -> 'variants' -> vr.k ->> 'acRooms'), '') <> ''
         or coalesce(trim(v_inv -> g.k -> 'variants' -> vr.k ->> 'nonAcRooms'), '') <> ''
         or coalesce(trim(v_inv -> g.k ->> 'acRooms'), '') <> ''
         or coalesce(trim(v_inv -> g.k ->> 'nonAcRooms'), '') <> ''
    );

  select coalesce(sum(passengers), 0) into v_booked
    from public.lb_bookings
    where launch_id = new.launch_id and journey_date = new.journey_date
      and status = 'confirmed';
  if v_launch.capacity > 0 and v_booked + new.passengers > v_launch.capacity then
    raise exception 'Not enough passenger places left on this launch for that date.';
  end if;

  if not v_has_inv then
    v_expected := case new.cabin_category
      when 'Deck Seat' then v_launch.deck_fare
      when 'Deck Ticket' then v_launch.deck_fare
      when 'AC Cabin' then v_launch.ac_cabin_fare
      when 'Non-AC Cabin' then v_launch.non_ac_cabin_fare
      else 0 end;
    if v_expected <= 0 then
      raise exception 'That category is not offered on this launch. Choose another category.';
    end if;
    new.fare_bdt := v_expected * new.passengers;
    new.seat_labels := '';
    new.cabin_room := null;
  elsif new.cabin_category = 'Deck Ticket' then
    if coalesce((v_inv ->> 'deckCount')::integer, 0) <= 0
       or v_launch.deck_fare <= 0 then
      raise exception 'Deck tickets are not offered on this launch.';
    end if;
    select coalesce(sum(passengers), 0) into v_deck_sold
      from public.lb_bookings
      where launch_id = new.launch_id and journey_date = new.journey_date
        and status = 'confirmed'
        and cabin_category in ('Deck Ticket', 'Deck Seat');
    if v_deck_sold + new.passengers > (v_inv ->> 'deckCount')::integer then
      raise exception 'Not enough deck tickets left on this launch for that date.';
    end if;
    new.fare_bdt := v_launch.deck_fare * new.passengers;
    new.seat_labels := '';
    new.cabin_room := null;
  elsif new.cabin_category in ('Bus Seat (Chair)', 'Sofa Zone') then
    v_labels := array(
      select distinct trim(x)
      from unnest(string_to_array(new.seat_labels, ',')) as x
      where trim(x) <> '');
    if coalesce(array_length(v_labels, 1), 0) <> new.passengers then
      raise exception 'Select exactly one seat/sofa per passenger.';
    end if;
    v_valid := '{}';
    if new.cabin_category = 'Sofa Zone' then
      if coalesce((v_inv ->> 'sofaTotal')::integer, 0) <= 0
         or coalesce((v_inv ->> 'sofaFare')::integer, 0) <= 0 then
        raise exception 'Sofa zone is not offered on this launch.';
      end if;
      for v_i in 1 .. (v_inv ->> 'sofaTotal')::integer loop
        v_valid := v_valid || ('S' || v_i::text);
      end loop;
      new.fare_bdt := (v_inv ->> 'sofaFare')::integer * new.passengers;
    else
      if coalesce((v_inv ->> 'seatTotal')::integer, 0) <= 0
         or coalesce((v_inv ->> 'seatFare')::integer, 0) <= 0 then
        raise exception 'Bus seats are not offered on this launch.';
      end if;
      v_per_row := greatest(coalesce((v_inv ->> 'seatsPerRow')::integer, 10), 1);
      for v_i in 0 .. (v_inv ->> 'seatTotal')::integer - 1 loop
        v_row := v_i / v_per_row;
        v_label := case
          when v_row < 26 then substr(v_letters, v_row + 1, 1)
          else substr(v_letters, (v_row / 26), 1)
               || substr(v_letters, (v_row % 26) + 1, 1) end
          || ((v_i % v_per_row) + 1)::text;
        v_valid := v_valid || v_label;
      end loop;
      new.fare_bdt := (v_inv ->> 'seatFare')::integer * new.passengers;
    end if;
    foreach v_label in array v_labels loop
      if not (v_label = any (v_valid)) then
        raise exception 'Seat/sofa % does not exist on this launch.', v_label;
      end if;
    end loop;
    new.seat_labels := array_to_string(v_labels, ',');
    new.cabin_room := null;
  else
    -- Cabin: "<Type> Cabin · <section> (AC|Non-AC)"
    v_m := regexp_match(new.cabin_category,
      '^(Single|Double|Family|VIP) Cabin · (.+) \((AC|Non-AC)\)$');
    if v_m is null then
      raise exception 'That category is not offered on this launch. Choose another category.';
    end if;
    v_group_key := lower(v_m[1]);
    v_variant_label := v_m[2];
    v_ac := v_m[3] = 'AC';
    v_sleeps := case v_group_key
      when 'single' then 1 when 'double' then 2
      when 'family' then 4 else 2 end;
    v_variant_key := case v_variant_label
      when 'Balcony + Attached Washroom' then 'both'
      when 'Attached Washroom' then 'washroom'
      when 'Balcony' then 'balcony'
      when 'No Washroom · No Balcony' then 'neither'
      else null end;
    if v_variant_key is null then
      raise exception 'That cabin section is not offered on this launch.';
    end if;
    if new.passengers > v_sleeps then
      raise exception 'That cabin sleeps %. Reduce passengers or choose a larger cabin.', v_sleeps;
    end if;
    v_group := coalesce(v_inv -> v_group_key, '{}'::jsonb);
    select exists (
      select 1 from (values ('both'), ('washroom'), ('balcony'), ('neither')) as vr(k)
      where coalesce(trim(v_group -> 'variants' -> vr.k ->> 'acRooms'), '') <> ''
         or coalesce(trim(v_group -> 'variants' -> vr.k ->> 'nonAcRooms'), '') <> ''
    ) into v_has_variant_rooms;
    if v_has_variant_rooms then
      v_variant := coalesce(v_group -> 'variants' -> v_variant_key, '{}'::jsonb);
    else
      v_fold_key := case
        when coalesce((v_group ->> 'attachedWashroom')::boolean, false)
          then 'washroom' else 'neither' end;
      if v_group_key = 'vip'
         and coalesce(trim(v_group ->> 'acRooms'), '') = ''
         and coalesce(trim(v_group ->> 'nonAcRooms'), '') = ''
         and coalesce((v_inv ->> 'vipCount')::integer, 0) > 0 then
        v_fold_key := case
          when coalesce((v_inv ->> 'vipAttachedWashroom')::boolean, true)
            then 'washroom' else 'neither' end;
        if v_variant_key <> v_fold_key or not v_ac then
          raise exception 'That cabin section is not offered on this launch.';
        end if;
        v_rooms := array(
          select 'VIP-' || g::text
          from generate_series(1, least((v_inv ->> 'vipCount')::integer, 10)) as g);
        v_expected := coalesce((v_inv ->> 'vipFare')::integer, 0);
      elsif v_variant_key = v_fold_key then
        v_variant := v_group;
      else
        v_variant := '{}'::jsonb;
      end if;
    end if;
    if v_rooms is null then
      v_rooms := public.lb_parse_rooms(
        case when v_ac then v_variant ->> 'acRooms'
             else v_variant ->> 'nonAcRooms' end);
      v_expected := coalesce(
        (case when v_ac then v_variant ->> 'acFare'
              else v_variant ->> 'nonAcFare' end)::integer, 0);
    end if;
    if v_expected <= 0 or new.cabin_room is null
       or not (new.cabin_room = any (v_rooms)) then
      raise exception 'Select a specific room in that cabin section.';
    end if;
    new.fare_bdt := v_expected;
    new.seat_labels := '';
  end if;

  if new.fare_bdt <= 0 or new.fare_bdt > 1000000 then
    raise exception 'Fare could not be determined for this booking.';
  end if;

  -- Server-generated ticket identity (unguessable, never client-chosen).
  new.ref := 'LB-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));
  new.ticket_code := 'TKT-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));
  return new;
end;
$$;

-- Case-insensitive TrxID uniqueness (guard already upper-cases).
create unique index if not exists lb_bookings_transaction_id_upper_unique
  on public.lb_bookings (upper(transaction_id))
  where transaction_id is not null and transaction_id <> '';

-- ------------------------------------------------------------ reviews RPC
create or replace function public.lb_add_review(
  p_company_launch_id bigint, p_author text, p_passenger_phone text,
  p_kind text, p_rating integer, p_body text
) returns bigint language plpgsql security definer
set search_path = public as $$
declare
  v_launch public.lb_company_launches%rowtype;
  v_id bigint;
  v_recent integer;
begin
  if public.lb_current_email() = '' then
    raise exception 'Please log in to write a review or complaint.';
  end if;
  if p_kind not in ('review', 'complaint') then
    raise exception 'Invalid review type.';
  end if;
  if length(trim(p_author)) < 2 or length(p_author) > 100 then
    raise exception 'Enter your name.';
  end if;
  if trim(p_passenger_phone) !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Enter your 11-digit mobile number so the Admin can contact you if needed.';
  end if;
  if length(trim(p_body)) < 3 or length(p_body) > 2000 then
    raise exception 'Write a little more (up to 2000 characters).';
  end if;
  if p_kind = 'review' and (p_rating < 1 or p_rating > 5) then
    raise exception 'Give the launch a star rating (1-5) for a review.';
  end if;
  select count(*) into v_recent from public.lb_reviews
    where passenger_phone = trim(p_passenger_phone)
      and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'Too many reviews in a short time. Please wait a little and try again.';
  end if;
  select * into v_launch from public.lb_company_launches
  where id = p_company_launch_id;
  if not found or v_launch.status <> 'active' then
    raise exception 'That launch is not currently active. Choose a launch from the active list.';
  end if;
  insert into public.lb_reviews
    (launch_name, author, rating, body, kind, company_launch_id,
     launch_id, company_name, passenger_phone)
  values (
    v_launch.name, left(trim(p_author), 100),
    case when p_kind = 'review' then p_rating else 0 end,
    left(trim(p_body), 2000), p_kind, p_company_launch_id,
    'company-' || p_company_launch_id::text,
    v_launch.company_name, trim(p_passenger_phone)
  ) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function
  public.lb_add_review(bigint, text, text, text, integer, text) from anon;
grant execute on function
  public.lb_add_review(bigint, text, text, text, integer, text)
  to authenticated;

-- ------------------------------------------- notifications + audit by trigger
drop policy if exists "notifications insert" on public.lb_notifications;
drop policy if exists "audit insert" on public.lb_audit_logs;
revoke insert, update, delete on public.lb_notifications from anon;
revoke insert, delete on public.lb_notifications from authenticated;
revoke insert, update, delete on public.lb_audit_logs from anon, authenticated;
revoke all on public.lb_booking_seats from anon, authenticated;
revoke truncate, references, trigger on all tables in schema public
  from anon, authenticated;

drop policy if exists "notifications update own or admin" on public.lb_notifications;
create policy "notifications update own or admin" on public.lb_notifications
  for update to authenticated
  using (
    public.is_launch_admin()
    or (user_email <> '' and lower(user_email) = public.lb_current_email())
  )
  with check (
    public.is_launch_admin()
    or (user_email <> '' and lower(user_email) = public.lb_current_email())
  );

create or replace function public.lb_guard_notification()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if (to_jsonb(new) - 'is_read') is distinct from (to_jsonb(old) - 'is_read') then
    raise exception 'Notifications can only be marked as read.';
  end if;
  return new;
end;
$$;
drop trigger if exists lb_guard_notification_trg on public.lb_notifications;
create trigger lb_guard_notification_trg
  before update on public.lb_notifications
  for each row execute function public.lb_guard_notification();

create or replace function public.lb_notify(
  p_kind text, p_title text, p_body text,
  p_title_bn text, p_body_bn text, p_targets text[]
) returns void language plpgsql security definer
set search_path = public as $$
declare v_target text;
begin
  for v_target in
    select distinct lower(trim(coalesce(x, '')))
    from unnest(coalesce(p_targets, '{}')) as x
  loop
    insert into public.lb_notifications
      (kind, title, body, title_bn, body_bn, user_email)
    values (p_kind, p_title, p_body, p_title_bn, p_body_bn,
            v_target);
  end loop;
end;
$$;

create or replace function public.lb_audit(
  p_actor text, p_action text, p_target text, p_detail text default ''
) returns void language plpgsql security definer
set search_path = public as $$
begin
  insert into public.lb_audit_logs (actor, action, target, detail)
  values (left(coalesce(nullif(p_actor, ''), 'guest'), 160),
          left(p_action, 80), left(p_target, 200), left(coalesce(p_detail, ''), 500));
end;
$$;

create or replace function public.lb_booking_events()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_owner text;
  v_cod boolean;
begin
  select lower(owner_email) into v_owner
    from public.lb_company_launches where id = new.company_launch_id;
  v_cod := new.payment_method = 'cod';
  if tg_op = 'INSERT' then
    perform public.lb_notify('booking',
      case when v_cod then 'Ticket issued — pay cash at the ghat'
           else 'Ticket issued — payment pending verification' end,
      new.launch_name || ' · ' || new.from_port || ' → ' || new.to_port
        || ' on ' || new.journey_date::text || '. Reference ' || new.ref
        || case when v_cod
             then '. Pay ' || new.fare_bdt::text
                  || ' BDT in cash at the ghat/launch before boarding; '
                  || new.company_name
                  || ' will approve the ticket after receiving the cash. Until then it stays Pending.'
             else '. Your ticket was sent to ' || new.company_name
                  || ' for approval (the Super Admin oversees it) to verify your TrxID '
                  || coalesce(new.transaction_id, '—')
                  || '. Keep your payment confirmation until it is verified.' end,
      case when v_cod then 'টিকিট তৈরি হয়েছে — ঘাটে নগদ টাকা দিন'
           else 'টিকিট তৈরি হয়েছে — পেমেন্ট যাচাই বাকি' end,
      new.launch_name || ' · ' || new.from_port || ' → ' || new.to_port
        || ', তারিখ ' || new.journey_date::text || '। রেফারেন্স ' || new.ref || '।',
      array[new.passenger_email, coalesce(v_owner, ''), '']);
    perform public.lb_audit(
      coalesce(nullif(new.passenger_email, ''), 'guest'),
      'booking.create', new.ref,
      new.launch_name || ' ' || new.from_port || '→' || new.to_port || ' '
        || new.journey_date::text || ' ' || new.cabin_category || ' '
        || new.payment_method);
    return new;
  end if;
  if new.payment_status is distinct from old.payment_status
     or new.status is distinct from old.status then
    if new.payment_status = 'verified' then
      perform public.lb_notify('booking', 'Payment verified',
        'Ticket ' || new.ref || ' for ' || new.launch_name || ' on '
          || new.journey_date::text
          || ' is approved and ready for boarding — open My Tickets and download it again so the QR code shows "Verified".',
        'পেমেন্ট যাচাই সম্পন্ন',
        new.launch_name || ', তারিখ ' || new.journey_date::text
          || ' — টিকিট ' || new.ref
          || ' অনুমোদিত। "আমার টিকিট" থেকে আবার ডাউনলোড করুন, তাহলে কিউআর কোডে "Verified" দেখাবে।',
        array[new.passenger_email, '']);
    elsif new.payment_status = 'rejected' then
      perform public.lb_notify('booking', 'Payment could not be verified',
        'Ticket ' || new.ref || ' was cancelled because the payment could not be verified. Email support if this is a mistake.',
        'পেমেন্ট যাচাই করা যায়নি',
        'টিকিট ' || new.ref || ' বাতিল হয়েছে — পেমেন্ট যাচাই করা যায়নি। ভুল হয়ে থাকলে ইমেইলে যোগাযোগ করুন।',
        array[new.passenger_email, '']);
    elsif new.status = 'cancelled' then
      perform public.lb_notify('booking', 'Booking cancelled',
        new.launch_name || ' on ' || new.journey_date::text
          || ' (ref ' || new.ref || ') was cancelled.',
        'বুকিং বাতিল হয়েছে',
        new.launch_name || ', তারিখ ' || new.journey_date::text
          || ' (রেফারেন্স ' || new.ref || ') বাতিল হয়েছে।',
        array[new.passenger_email, coalesce(v_owner, ''), '']);
    end if;
    perform public.lb_audit(
      coalesce(nullif(public.lb_current_email(), ''), 'system'),
      'booking.decide', new.ref,
      old.payment_status || '/' || old.status || ' -> '
        || new.payment_status || '/' || new.status);
  end if;
  return new;
end;
$$;
drop trigger if exists lb_booking_events_trg on public.lb_bookings;
create trigger lb_booking_events_trg
  after insert or update on public.lb_bookings
  for each row execute function public.lb_booking_events();

create or replace function public.lb_launch_events()
returns trigger language plpgsql security definer
set search_path = public as $$
declare v_passengers text[];
begin
  if tg_op = 'INSERT' then
    perform public.lb_notify('approval', 'New launch pending verification',
      new.name || ' (' || new.route_from || ' → ' || new.route_to
        || ') was submitted by ' || new.company_name
        || ' and is waiting for Super Admin verification before it can sell tickets.',
      'নতুন লঞ্চ যাচাইয়ের অপেক্ষায়',
      new.name || ' (' || new.route_from || ' → ' || new.route_to || ') '
        || new.company_name || ' জমা দিয়েছে — টিকিট বিক্রির আগে সুপার অ্যাডমিনের যাচাই বাকি।',
      array['', new.owner_email]);
    perform public.lb_audit(new.owner_email, 'launch.register', new.name,
      new.route_from || '→' || new.route_to || ' · ' || new.company_name);
    return new;
  end if;
  if tg_op = 'DELETE' then
    perform public.lb_notify('approval', 'Launch post deleted',
      old.name || ' (' || old.route_from || ' → ' || old.route_to
        || ') was deleted and no longer appears on the platform.',
      'লঞ্চের পোস্ট মুছে ফেলা হয়েছে',
      old.name || ' (' || old.route_from || ' → ' || old.route_to
        || ') মুছে ফেলা হয়েছে — এটি আর প্ল্যাটফর্মে দেখা যাবে না।',
      array['', old.owner_email]);
    perform public.lb_audit(
      coalesce(nullif(public.lb_current_email(), ''), 'system'),
      'launch.delete', old.name, old.company_name);
    return old;
  end if;
  if new.status is distinct from old.status then
    perform public.lb_notify('approval',
      case when new.status = 'active' then 'Launch verified and live'
           else 'Launch status updated' end,
      case when new.status = 'active'
        then new.name || ' (' || new.route_from || ' → ' || new.route_to
             || ') was verified by the Super Admin and can now sell tickets.'
        else new.name || ' is now ' || replace(new.status, '_', ' ') || '.' end,
      case when new.status = 'active' then 'লঞ্চ যাচাই হয়ে চালু হয়েছে'
           else 'লঞ্চের অবস্থা হালনাগাদ হয়েছে' end,
      new.name || ' — অবস্থা: ' || new.status,
      array[new.owner_email]);
    perform public.lb_audit(
      coalesce(nullif(public.lb_current_email(), ''), 'system'),
      'launch.status', new.name, new.status);
  end if;
  if new.delayed_departure_time is distinct from old.delayed_departure_time then
    select coalesce(array_agg(distinct lower(passenger_email)), '{}')
      into v_passengers
      from public.lb_bookings
      where company_launch_id = new.id and status = 'confirmed'
        and passenger_email <> '';
    perform public.lb_notify('delay',
      case when new.delayed_departure_time is not null
           then 'Departure delayed' else 'Delay cleared' end,
      case when new.delayed_departure_time is not null
        then new.name || ' (' || new.route_from || ' → ' || new.route_to
             || ') will now depart at ' || new.delayed_departure_time
             || ' instead of ' || new.departure_time || '. '
             || coalesce(new.delay_note, '')
        else new.name || ' is back to its scheduled departure '
             || new.departure_time || '.' end,
      case when new.delayed_departure_time is not null
           then 'ছাড়ার সময় পিছিয়েছে' else 'দেরি শেষ — নির্ধারিত সময়েই ছাড়বে' end,
      new.name || ' (' || new.route_from || ' → ' || new.route_to || ')',
      array['', new.owner_email] || v_passengers);
    perform public.lb_audit(new.owner_email, 'launch.delay', new.name,
      coalesce(new.delayed_departure_time, 'cleared'));
  end if;
  return new;
end;
$$;
drop trigger if exists lb_launch_events_trg on public.lb_company_launches;
create trigger lb_launch_events_trg
  after insert or update or delete on public.lb_company_launches
  for each row execute function public.lb_launch_events();

create or replace function public.lb_application_events()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.lb_notify('approval', 'Company registration pending approval',
      new.company_name
        || ' applied to join Launch Bangladesh. The company cannot publish launches, schedules or fares until a Super Admin approves the registration.',
      'কোম্পানির নিবন্ধন অনুমোদনের অপেক্ষায়',
      new.company_name
        || ' লঞ্চ বাংলাদেশে যোগ দিতে আবেদন করেছে। সুপার অ্যাডমিন অনুমোদন না দেওয়া পর্যন্ত লঞ্চ, সময়সূচি বা ভাড়া প্রকাশ করা যাবে না।',
      array['', new.contact_email]);
    perform public.lb_audit(new.contact_email, 'company.apply', new.company_name);
  elsif new.status is distinct from old.status and new.status <> 'pending' then
    perform public.lb_notify('approval',
      case when new.status = 'approved'
           then 'Company registration approved'
           else 'Company registration not approved' end,
      case when new.status = 'approved'
        then new.company_name
             || ' is approved. You can now add launches — each launch still needs Super Admin verification before it sells tickets.'
        else new.company_name
             || ' was not approved. Please email the Super Admin for the reason, then apply again.' end,
      case when new.status = 'approved'
           then 'কোম্পানির নিবন্ধন অনুমোদিত'
           else 'কোম্পানির নিবন্ধন অনুমোদিত হয়নি' end,
      new.company_name || ' — অবস্থা: ' || new.status,
      array[new.contact_email, '']);
    perform public.lb_audit('super_admin', 'company.decide',
      new.company_name, new.status);
  end if;
  return new;
end;
$$;
drop trigger if exists lb_application_events_trg on public.lb_company_applications;
create trigger lb_application_events_trg
  after insert or update on public.lb_company_applications
  for each row execute function public.lb_application_events();

create or replace function public.lb_review_events()
returns trigger language plpgsql security definer
set search_path = public as $$
declare v_owner text;
begin
  if tg_op = 'DELETE' then
    perform public.lb_audit(
      coalesce(nullif(public.lb_current_email(), ''), 'system'),
      'review.delete', old.launch_name, old.kind || ' by ' || old.author);
    return old;
  end if;
  select lower(owner_email) into v_owner
    from public.lb_company_launches where id = new.company_launch_id;
  perform public.lb_notify(new.kind,
    case when new.kind = 'complaint' then 'New passenger complaint'
         else 'New passenger review' end,
    new.author || ' wrote a ' || new.kind || ' for ' || new.launch_name
      || ' (' || new.company_name
      || '). It is visible to the Super Admin (name + mobile) and the owning company (name only).',
    case when new.kind = 'complaint' then 'যাত্রীর নতুন অভিযোগ'
         else 'যাত্রীর নতুন রিভিউ' end,
    new.author || ' ' || new.launch_name || ' (' || new.company_name
      || ') নিয়ে লিখেছেন।',
    array['', coalesce(v_owner, '')]);
  perform public.lb_audit(
    coalesce(nullif(public.lb_current_email(), ''), 'guest'),
    'review.' || new.kind, new.launch_name, new.company_name);
  return new;
end;
$$;
drop trigger if exists lb_review_events_trg on public.lb_reviews;
create trigger lb_review_events_trg
  after insert or delete on public.lb_reviews
  for each row execute function public.lb_review_events();

-- ------------------------------------------------------------- profiles
create or replace function public.lb_guard_profile()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  new.id := old.id;
  new.email := old.email;
  if lower(new.email) = 'sajid242-15-137@diu.edu.bd' then
    new.role := 'admin';
    new.company_status := 'approved';
  elsif new.role = 'admin' then
    new.role := old.role;
  end if;
  new.full_name := left(coalesce(new.full_name, ''), 100);
  new.company_name := left(coalesce(new.company_name, ''), 120);
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists lb_guard_profile_trg on public.profiles;
create trigger lb_guard_profile_trg
  before update on public.profiles
  for each row execute function public.lb_guard_profile();
revoke insert, delete on public.profiles from anon, authenticated;

-- --------------------------------------------------------------- storage
drop policy if exists "launch photos own update" on storage.objects;
create policy "launch photos own update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'launch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'launch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.lb_is_approved_company()
  );

-- ------------------------------------------- function execute lockdown
revoke execute on function public.handle_new_launch_user() from public, anon, authenticated;
revoke execute on function public.lb_guard_launch() from public, anon, authenticated;
revoke execute on function public.lb_guard_booking() from public, anon, authenticated;
revoke execute on function public.lb_sync_booking_seats() from public, anon, authenticated;
revoke execute on function public.lb_guard_application() from public, anon, authenticated;
revoke execute on function public.lb_guard_launch_content() from public, anon, authenticated;
revoke execute on function public.lb_guard_notification() from public, anon, authenticated;
revoke execute on function public.lb_guard_profile() from public, anon, authenticated;
revoke execute on function public.lb_notify(text, text, text, text, text, text[])
  from public, anon, authenticated;
revoke execute on function public.lb_audit(text, text, text, text)
  from public, anon, authenticated;
revoke execute on function public.lb_booking_events() from public, anon, authenticated;
revoke execute on function public.lb_launch_events() from public, anon, authenticated;
revoke execute on function public.lb_application_events() from public, anon, authenticated;
revoke execute on function public.lb_review_events() from public, anon, authenticated;
revoke execute on function public.lb_parse_rooms(text) from public, anon, authenticated;
revoke execute on function public.lb_owns_launch(bigint) from public, anon;
grant execute on function public.lb_owns_launch(bigint) to authenticated;
