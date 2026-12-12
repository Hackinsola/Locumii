-- 044_nearby_booking.sql
-- Availability-first booking (decision 2026-12-12): a hospital sees verified
-- professionals who are free and live nearby, requests one directly, the
-- professional accepts within 2 hours, and the hospital pays within 2 hours to
-- secure the shift. Paying creates an ordinary filled shift with an accepted bid,
-- so confirmation, payout and ratings work exactly as for bid-based shifts.
--
-- What this adds:
--   1. user_locations: one private map point per user (owner-only RLS). Never
--      exposed to other users; distance is computed server-side.
--   2. professional_profiles: weekly day/night slots, "available tonight",
--      travel radius and minimum shift rate (all public profile data).
--   3. booking_requests: the request -> accept -> pay record (no client writes).
--   4. RPCs: nearby_professionals, create_booking_request,
--      respond_booking_request, cancel_booking_request (signed-in users), and
--      fulfil_booking_request + notify_nearby_for_shift (service_role only, called
--      by the verify-payment Edge Function).
--
-- Money note: *_naira columns hold INTEGER KOBO, as everywhere else (see 006).
-- Requires 043 (shifts.facility_fee_naira). Apply 043 first, then this file,
-- then deploy verify-payment.

-- ---------------------------------------------------------------------------
-- 1. Private locations
-- ---------------------------------------------------------------------------
create table if not exists public.user_locations (
  user_id    uuid primary key references public.users (id) on delete cascade,
  latitude   double precision not null check (latitude between -90 and 90),
  longitude  double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);

comment on table public.user_locations is
  'One approximate map point per user (rounded on the client). Owner-only; other users only ever see a distance computed by nearby_professionals.';

drop trigger if exists user_locations_set_updated_at on public.user_locations;
create trigger user_locations_set_updated_at
  before update on public.user_locations
  for each row execute function public.set_updated_at();

alter table public.user_locations enable row level security;

drop policy if exists user_locations_select_own on public.user_locations;
create policy user_locations_select_own
  on public.user_locations for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists user_locations_insert_own on public.user_locations;
create policy user_locations_insert_own
  on public.user_locations for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists user_locations_update_own on public.user_locations;
create policy user_locations_update_own
  on public.user_locations for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists user_locations_delete_own on public.user_locations;
create policy user_locations_delete_own
  on public.user_locations for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Professional availability for booking
-- ---------------------------------------------------------------------------
alter table public.professional_profiles
  add column if not exists shift_slots jsonb not null default '{}'::jsonb,
  add column if not exists available_tonight_until timestamptz,
  add column if not exists travel_radius_km smallint not null default 8
    check (travel_radius_km between 1 and 50),
  add column if not exists min_rate_naira integer
    check (min_rate_naira is null or min_rate_naira > 0);

comment on column public.professional_profiles.shift_slots is
  'Weekly booking slots as { mon: { day: bool, night: bool }, ... }. Day = 08:00-20:00, night = 20:00-08:00 (Africa/Lagos).';
comment on column public.professional_profiles.available_tonight_until is
  'When set in the future, the professional is free tonight for urgent requests.';
comment on column public.professional_profiles.travel_radius_km is
  'How far the professional will travel for a shift.';
comment on column public.professional_profiles.min_rate_naira is
  'Lowest 12-hour shift rate the professional accepts (integer kobo). Null = no minimum.';

-- ---------------------------------------------------------------------------
-- 3. Booking requests
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'booking_request_status') then
    create type booking_request_status as enum (
      'requested', 'accepted', 'declined', 'cancelled', 'expired', 'paid'
    );
  end if;
end $$;

create table if not exists public.booking_requests (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facility_profiles (user_id) on delete cascade,
  professional_id uuid not null references public.professional_profiles (user_id) on delete cascade,
  role_required   text not null,
  start_time      timestamptz not null,
  end_time        timestamptz not null,
  pay_rate_naira  integer not null check (pay_rate_naira > 0),
  requirements    text,
  city            text not null,
  distance_km     numeric(5, 1),
  status          booking_request_status not null default 'requested',
  accept_by       timestamptz not null,
  pay_by          timestamptz,
  responded_at    timestamptz,
  paid_at         timestamptz,
  shift_id        uuid references public.shifts (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint booking_requests_time_order check (end_time > start_time)
);

comment on column public.booking_requests.pay_rate_naira is
  'Shift rate offered (integer kobo). The facility pays this + the facility fee; the professional receives this - their fee.';

create index if not exists booking_requests_facility_idx
  on public.booking_requests (facility_id, created_at desc);
create index if not exists booking_requests_professional_idx
  on public.booking_requests (professional_id, created_at desc);

-- One live request per facility/professional pair at a time.
create unique index if not exists booking_requests_one_live_per_pair
  on public.booking_requests (facility_id, professional_id)
  where status in ('requested', 'accepted');

drop trigger if exists booking_requests_set_updated_at on public.booking_requests;
create trigger booking_requests_set_updated_at
  before update on public.booking_requests
  for each row execute function public.set_updated_at();

alter table public.booking_requests enable row level security;

drop policy if exists booking_requests_select_party on public.booking_requests;
create policy booking_requests_select_party
  on public.booking_requests for select
  to authenticated
  using (
    facility_id = (select auth.uid())
    or professional_id = (select auth.uid())
    or public.is_admin()
  );

-- No client INSERT/UPDATE/DELETE policies: every write goes through the
-- functions below, which check the caller, the state and the deadlines.

-- ---------------------------------------------------------------------------
-- Helpers (private: not exposed as RPCs)
-- ---------------------------------------------------------------------------
create or replace function private.distance_km(
  lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision
)
returns double precision
language sql
immutable
as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- Is the professional free for a shift starting at p_start? Day shifts start
-- 07:00-17:59 Lagos time, everything else counts as a night shift.
create or replace function private.is_free_for(
  p_slots jsonb, p_tonight_until timestamptz, p_start timestamptz
)
returns boolean
language sql
stable
as $$
  select case
    when p_start is null then false
    when p_tonight_until is not null and p_tonight_until > now()
         and p_start <= p_tonight_until
         and extract(hour from p_start at time zone 'Africa/Lagos') not between 7 and 17
      then true
    else coalesce((
      p_slots
        -> (array['sun','mon','tue','wed','thu','fri','sat'])[
             extract(dow from p_start at time zone 'Africa/Lagos')::int + 1]
        ->> (case when extract(hour from p_start at time zone 'Africa/Lagos') between 7 and 17
                  then 'day' else 'night' end)
    )::boolean, false)
  end;
$$;

-- Does the professional already have an accepted shift overlapping this window?
create or replace function private.has_overlapping_booking(
  p_professional_id uuid, p_start timestamptz, p_end timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bids b
    join public.shifts s on s.id = b.shift_id
    where b.professional_id = p_professional_id
      and b.status = 'accepted'
      and s.status in ('filled', 'in_progress')
      and s.start_time < p_end
      and s.end_time > p_start
  ) or exists (
    select 1 from public.booking_requests r
    where r.professional_id = p_professional_id
      and r.status = 'accepted'
      and r.pay_by > now()
      and r.start_time < p_end
      and r.end_time > p_start
  );
$$;

-- Marks requests whose answer or payment window has passed. Called lazily by the
-- functions below (and safe to schedule with pg_cron later).
create or replace function private.expire_booking_requests()
returns void
language sql
security definer
set search_path = public
as $$
  update public.booking_requests
    set status = 'expired'
    where (status = 'requested' and accept_by < now())
       or (status = 'accepted' and pay_by < now() - interval '30 minutes');
$$;

create or replace function private.notify(
  p_user_id uuid, p_type text, p_title text, p_body text, p_link text, p_sms boolean
)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare
  v_phone text;
begin
  insert into public.notifications (user_id, type, title, body, link)
  values (p_user_id, p_type, p_title, p_body, p_link);

  if p_sms then
    select coalesce(u.phone, p.phone) into v_phone
    from public.users u
    left join public.professional_profiles p on p.user_id = u.id
    where u.id = p_user_id;
    perform private.dispatch_sms(v_phone, p_body);
  end if;
end;
$$;

revoke all on function private.distance_km(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.is_free_for(jsonb, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.has_overlapping_booking(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.expire_booking_requests() from public, anon, authenticated;
revoke all on function private.notify(uuid, text, text, text, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4a. nearby_professionals: what a verified facility sees on the Nearby screen.
-- Returns distance only (rounded to 0.1 km), never coordinates or contacts.
-- ---------------------------------------------------------------------------
create or replace function public.nearby_professionals(
  p_specialty       professional_specialty default null,
  p_start           timestamptz default null,
  p_end             timestamptz default null,
  p_radius_km       integer default 15,
  p_professional_id uuid default null
)
returns table (
  professional_id    uuid,
  full_name          text,
  specialty          professional_specialty,
  years_experience   integer,
  avg_rating         numeric,
  avatar_path        text,
  distance_km        numeric,
  travel_radius_km   smallint,
  min_rate_naira     integer,
  completed_shifts   integer,
  available_tonight  boolean,
  free_for_shift     boolean,
  licence_expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lat double precision;
  v_lng double precision;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'facility' then
    raise exception 'Only facilities can search for nearby professionals';
  end if;

  if not exists (
    select 1 from public.facility_profiles f
    where f.user_id = auth.uid() and f.is_verified
  ) then
    raise exception 'Your facility must be verified before you can see nearby professionals';
  end if;

  select l.latitude, l.longitude into v_lat, v_lng
  from public.user_locations l where l.user_id = auth.uid();
  if v_lat is null then
    raise exception 'Set your facility location first';
  end if;

  return query
  with candidates as (
    select
      p.user_id,
      p.full_name,
      p.specialty,
      p.years_experience,
      p.avg_rating,
      p.avatar_path,
      p.travel_radius_km,
      p.min_rate_naira,
      p.shift_slots,
      p.available_tonight_until,
      private.distance_km(v_lat, v_lng, l.latitude, l.longitude) as dist
    from public.professional_profiles p
    join public.user_locations l on l.user_id = p.user_id
    where p.is_verified
      and p.available_for_locum
      and (p_specialty is null or p.specialty = p_specialty)
      and (p_professional_id is null or p.user_id = p_professional_id)
  )
  select
    c.user_id,
    c.full_name,
    c.specialty,
    c.years_experience,
    c.avg_rating,
    c.avatar_path,
    round(c.dist::numeric, 1),
    c.travel_radius_km,
    c.min_rate_naira,
    (
      select count(*)::int
      from public.bids b
      join public.shifts s on s.id = b.shift_id
      where b.professional_id = c.user_id and b.status = 'accepted' and s.status = 'completed'
    ),
    coalesce(c.available_tonight_until > now(), false),
    (
      private.is_free_for(c.shift_slots, c.available_tonight_until, p_start)
      and (p_end is null or not private.has_overlapping_booking(c.user_id, p_start, p_end))
    ),
    (
      select max(cr.expires_at)
      from public.credentials cr
      where cr.professional_id = c.user_id
        and cr.doc_type = 'mdcn_license'
        and cr.status = 'approved'
    )
  from candidates c
  where c.dist <= least(c.travel_radius_km, greatest(1, least(coalesce(p_radius_km, 15), 50)))
  order by 12 desc, 11 desc, 7 asc
  limit 50;
end;
$$;

revoke all on function public.nearby_professionals(professional_specialty, timestamptz, timestamptz, integer, uuid) from public, anon;
grant execute on function public.nearby_professionals(professional_specialty, timestamptz, timestamptz, integer, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4b. create_booking_request: a verified facility asks one professional.
-- ---------------------------------------------------------------------------
create or replace function public.create_booking_request(
  p_professional_id uuid,
  p_role_required   text,
  p_start           timestamptz,
  p_end             timestamptz,
  p_pay_rate_kobo   integer,
  p_requirements    text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_facility  public.facility_profiles%rowtype;
  v_pro       public.professional_profiles%rowtype;
  v_flat      double precision;
  v_flng      double precision;
  v_plat      double precision;
  v_plng      double precision;
  v_dist      double precision;
  v_live      integer;
  v_id        uuid;
begin
  perform private.expire_booking_requests();

  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'facility' then
    raise exception 'Only facilities can send booking requests';
  end if;

  select * into v_facility from public.facility_profiles where user_id = auth.uid();
  if not found or not v_facility.is_verified then
    raise exception 'Your facility must be verified before you can send requests';
  end if;

  select * into v_pro from public.professional_profiles where user_id = p_professional_id;
  if not found or not v_pro.is_verified or not v_pro.available_for_locum then
    raise exception 'This professional is not available for requests';
  end if;

  if p_role_required is null or length(trim(p_role_required)) = 0 then
    raise exception 'Add a role for the shift';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'The shift must end after it starts';
  end if;
  if p_start < now() + interval '30 minutes' then
    raise exception 'The shift must start at least 30 minutes from now';
  end if;
  if p_end - p_start > interval '24 hours' then
    raise exception 'A shift can be at most 24 hours long';
  end if;
  if p_pay_rate_kobo is null or p_pay_rate_kobo <= 0 then
    raise exception 'Add your offer for the shift';
  end if;
  if v_pro.min_rate_naira is not null and p_pay_rate_kobo < v_pro.min_rate_naira then
    raise exception 'Your offer is below this professional''s minimum rate';
  end if;

  select latitude, longitude into v_flat, v_flng from public.user_locations where user_id = auth.uid();
  select latitude, longitude into v_plat, v_plng from public.user_locations where user_id = p_professional_id;
  if v_flat is null then
    raise exception 'Set your facility location first';
  end if;
  if v_plat is null then
    raise exception 'This professional is not available for requests';
  end if;
  v_dist := private.distance_km(v_flat, v_flng, v_plat, v_plng);
  if v_dist > v_pro.travel_radius_km then
    raise exception 'This professional does not travel that far';
  end if;

  if private.has_overlapping_booking(p_professional_id, p_start, p_end) then
    raise exception 'This professional is already booked at that time';
  end if;

  select count(*) into v_live
  from public.booking_requests
  where facility_id = auth.uid() and status in ('requested', 'accepted');
  if v_live >= 10 then
    raise exception 'You have 10 open requests. Wait for answers or cancel some first';
  end if;

  if exists (
    select 1 from public.booking_requests
    where facility_id = auth.uid() and professional_id = p_professional_id
      and status in ('requested', 'accepted')
  ) then
    raise exception 'You already have an open request with this professional';
  end if;

  insert into public.booking_requests (
    facility_id, professional_id, role_required, start_time, end_time,
    pay_rate_naira, requirements, city, distance_km, status, accept_by
  ) values (
    auth.uid(), p_professional_id, trim(p_role_required), p_start, p_end,
    p_pay_rate_kobo, nullif(trim(coalesce(p_requirements, '')), ''), v_facility.city,
    round(v_dist::numeric, 1), 'requested', least(now() + interval '2 hours', p_start)
  )
  returning id into v_id;

  perform private.notify(
    p_professional_id,
    'booking_request',
    'New shift request',
    v_facility.facility_name || ' (' || round(v_dist::numeric, 1) || ' km away) is asking for you on '
      || to_char(p_start at time zone 'Africa/Lagos', 'FMDy FMDD Mon, FMHH12:MI am')
      || '. Reply within 2 hours on Locumii.',
    '/professional/requests',
    true
  );

  return v_id;
end;
$$;

revoke all on function public.create_booking_request(uuid, text, timestamptz, timestamptz, integer, text) from public, anon;
grant execute on function public.create_booking_request(uuid, text, timestamptz, timestamptz, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4c. respond_booking_request: the professional accepts or declines.
-- Accepting does not commit them until the facility pays.
-- ---------------------------------------------------------------------------
create or replace function public.respond_booking_request(p_request_id uuid, p_accept boolean)
returns booking_request_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req  public.booking_requests%rowtype;
  v_name text;
begin
  perform private.expire_booking_requests();

  select * into v_req from public.booking_requests where id = p_request_id for update;
  if not found or v_req.professional_id is distinct from auth.uid() then
    raise exception 'Request not found';
  end if;
  if v_req.status = 'expired' then
    -- Returned rather than raised, so the expiry above is kept.
    return 'expired';
  end if;
  if v_req.status <> 'requested' then
    raise exception 'This request has already been answered';
  end if;

  select full_name into v_name from public.professional_profiles where user_id = v_req.professional_id;

  if p_accept then
    if private.has_overlapping_booking(v_req.professional_id, v_req.start_time, v_req.end_time) then
      raise exception 'You are already booked at that time';
    end if;
    update public.booking_requests
      set status = 'accepted',
          responded_at = now(),
          pay_by = least(now() + interval '2 hours', start_time)
      where id = p_request_id;
    perform private.notify(
      v_req.facility_id, 'booking_accepted', 'Request accepted',
      v_name || ' accepted your shift request. Pay within 2 hours to secure it.',
      '/facility/nearby/' || v_req.professional_id, false
    );
    return 'accepted';
  end if;

  update public.booking_requests
    set status = 'declined', responded_at = now()
    where id = p_request_id;
  perform private.notify(
    v_req.facility_id, 'booking_declined', 'Request declined',
    v_name || ' can''t take this shift. You can ask someone else nearby.',
    '/facility/nearby', false
  );
  return 'declined';
end;
$$;

revoke all on function public.respond_booking_request(uuid, boolean) from public, anon;
grant execute on function public.respond_booking_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4d. cancel_booking_request: the facility withdraws before paying.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_booking_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.booking_requests%rowtype;
  v_facility_name text;
begin
  select * into v_req from public.booking_requests where id = p_request_id for update;
  if not found or v_req.facility_id is distinct from auth.uid() then
    raise exception 'Request not found';
  end if;
  if v_req.status not in ('requested', 'accepted') then
    raise exception 'Only an open request can be cancelled';
  end if;

  update public.booking_requests set status = 'cancelled' where id = p_request_id;

  if v_req.status = 'accepted' then
    select facility_name into v_facility_name from public.facility_profiles where user_id = v_req.facility_id;
    perform private.notify(
      v_req.professional_id, 'booking_cancelled', 'Request withdrawn',
      v_facility_name || ' withdrew their shift request before paying. You are free for that time.',
      '/professional/requests', false
    );
  end if;
end;
$$;

revoke all on function public.cancel_booking_request(uuid) from public, anon;
grant execute on function public.cancel_booking_request(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4e. fulfil_booking_request: called by verify-payment (service_role) after the
-- charge is verified. Atomically creates the shift, the accepted bid and marks
-- the request paid. The bid triggers (INV-02 verified, INV-03 overlap) and the
-- shift state machine (INV-07) still apply.
-- ---------------------------------------------------------------------------
create or replace function public.fulfil_booking_request(
  p_request_id    uuid,
  p_facility_id   uuid,
  p_reference     text,
  p_facility_fee  integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req      public.booking_requests%rowtype;
  v_shift_id uuid;
  v_bid_id   uuid;
begin
  select * into v_req from public.booking_requests where id = p_request_id for update;
  if not found or v_req.facility_id is distinct from p_facility_id then
    raise exception 'Request not found';
  end if;

  if v_req.status = 'paid' and v_req.shift_id is not null then
    return v_req.shift_id;
  end if;
  if v_req.status <> 'accepted' then
    raise exception 'This request is no longer waiting for payment';
  end if;
  -- 30-minute grace so a payment started just before the deadline still books.
  if v_req.pay_by < now() - interval '30 minutes' then
    raise exception 'The payment window for this request has passed';
  end if;

  insert into public.shifts (
    facility_id, role_required, start_time, end_time, pay_rate_naira,
    facility_fee_naira, requirements, city, status, paystack_reference
  ) values (
    v_req.facility_id, v_req.role_required, v_req.start_time, v_req.end_time,
    v_req.pay_rate_naira, p_facility_fee, v_req.requirements, v_req.city, 'open', p_reference
  )
  returning id into v_shift_id;

  insert into public.bids (shift_id, professional_id, status)
  values (v_shift_id, v_req.professional_id, 'pending')
  returning id into v_bid_id;

  update public.bids set status = 'accepted' where id = v_bid_id;
  update public.shifts set status = 'filled' where id = v_shift_id;

  update public.booking_requests
    set status = 'paid', paid_at = now(), shift_id = v_shift_id
    where id = p_request_id;

  return v_shift_id;
end;
$$;

revoke all on function public.fulfil_booking_request(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.fulfil_booking_request(uuid, uuid, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4f. notify_nearby_for_shift: "Invite these" on Post a shift. Tells verified
-- professionals of that specialty who are nearby and free that the shift is
-- open. Called by verify-payment (service_role) right after the shift is created.
-- ---------------------------------------------------------------------------
create or replace function public.notify_nearby_for_shift(
  p_shift_id  uuid,
  p_specialty professional_specialty
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_name  text;
  v_flat  double precision;
  v_flng  double precision;
  v_count integer := 0;
  v_pro   record;
begin
  select * into v_shift from public.shifts where id = p_shift_id;
  if not found or v_shift.status <> 'open' then
    return 0;
  end if;

  select facility_name into v_name from public.facility_profiles where user_id = v_shift.facility_id;
  select latitude, longitude into v_flat, v_flng from public.user_locations where user_id = v_shift.facility_id;
  if v_flat is null then
    return 0;
  end if;

  for v_pro in
    select p.user_id,
           private.distance_km(v_flat, v_flng, l.latitude, l.longitude) as dist
    from public.professional_profiles p
    join public.user_locations l on l.user_id = p.user_id
    where p.is_verified
      and p.available_for_locum
      and p.specialty = p_specialty
      and private.distance_km(v_flat, v_flng, l.latitude, l.longitude) <= p.travel_radius_km
      and private.is_free_for(p.shift_slots, p.available_tonight_until, v_shift.start_time)
      and not private.has_overlapping_booking(p.user_id, v_shift.start_time, v_shift.end_time)
    order by 2
    limit 20
  loop
    perform private.notify(
      v_pro.user_id, 'shift_invite', 'A shift near you',
      v_name || ' (' || round(v_pro.dist::numeric, 1) || ' km away) posted a shift on '
        || to_char(v_shift.start_time at time zone 'Africa/Lagos', 'FMDy FMDD Mon, FMHH12:MI am')
        || ' that fits your availability. Bid on Locumii.',
      '/professional/shifts/' || v_shift.id,
      true
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.notify_nearby_for_shift(uuid, professional_specialty) from public, anon, authenticated;
grant execute on function public.notify_nearby_for_shift(uuid, professional_specialty) to service_role;
