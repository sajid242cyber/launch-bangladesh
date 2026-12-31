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
    or exists (
      select 1 from public.lb_company_launches l
      where l.id = company_launch_id
        and lower(l.owner_email) = public.lb_current_email()
    )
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
    or exists (
      select 1 from public.lb_company_launches l
      where l.id = company_launch_id
        and lower(l.owner_email) = public.lb_current_email()
    )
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
    or exists (
      select 1 from public.lb_company_launches l
      where l.id = company_launch_id
        and lower(l.owner_email) = public.lb_current_email()
        and public.lb_is_approved_company()
    )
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
