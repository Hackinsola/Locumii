-- 045_pay_after_accept.sql
-- Pay after someone accepts (decision 2026-12-12). A facility no longer pays when
-- it posts a shift. It posts for free, professionals apply (bid), and the facility
-- pays the shift rate + 10% through Paystack at the moment it accepts one of them.
-- The professional's bid is their acceptance, so payment and acceptance happen in
-- one step and no shift is ever filled without a verified payment.
--
--   1. post_shift(): a verified facility posts an unpaid open shift (and can tell
--      nearby free professionals about it). Replaces the paid post in verify-payment.
--   2. fulfil_bid_payment(): service_role only. verify-payment calls it after it has
--      checked the Paystack charge. It records the reference and accepts the bid.
--   3. accept_bid(): now refuses unpaid shifts, so a facility cannot fill a shift
--      without paying. Shifts that were paid at posting (before this change) are
--      still accepted the old way.
--
-- Money note: like every other money column here, amounts are integer kobo
-- despite the _naira names (see 006 / 043).

-- 0. One Paystack payment can book only one shift.
create unique index if not exists shifts_paystack_reference_key
  on public.shifts (paystack_reference)
  where paystack_reference is not null;

-- ---------------------------------------------------------------------------
-- 1. post_shift
-- ---------------------------------------------------------------------------
create or replace function public.post_shift(
  p_role_required    text,
  p_start            timestamptz,
  p_end              timestamptz,
  p_pay_rate_kobo    integer,
  p_requirements     text default null,
  p_invite_specialty professional_specialty default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_facility public.facility_profiles%rowtype;
  v_unpaid   integer;
  v_id       uuid;
  v_invited  integer := 0;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'facility' then
    raise exception 'Only facilities can post shifts';
  end if;

  -- Posting is free now, so only verified facilities may post (it used to be
  -- limited by the payment itself).
  select * into v_facility from public.facility_profiles where user_id = auth.uid();
  if not found or not v_facility.is_verified then
    raise exception 'Your facility must be verified before you can post shifts';
  end if;
  if v_facility.city is null or length(trim(v_facility.city)) = 0 then
    raise exception 'Add your facility location on My Profile first';
  end if;

  if p_role_required is null or length(trim(p_role_required)) = 0 then
    raise exception 'Add a job title';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'The shift must end after it starts';
  end if;
  if p_start < now() then
    raise exception 'The shift must start in the future';
  end if;
  if p_end - p_start > interval '24 hours' then
    raise exception 'A shift can be at most 24 hours long';
  end if;
  if p_pay_rate_kobo is null or p_pay_rate_kobo <= 0 then
    raise exception 'Enter the pay for the shift';
  end if;

  -- Keeps free posting from being used to flood the job list.
  select count(*) into v_unpaid
  from public.shifts
  where facility_id = auth.uid() and status = 'open' and paystack_reference is null;
  if v_unpaid >= 20 then
    raise exception 'You have 20 open jobs waiting for applicants. Fill or cancel some first';
  end if;

  insert into public.shifts (
    facility_id, role_required, start_time, end_time, pay_rate_naira,
    facility_fee_naira, requirements, city, status, paystack_reference
  ) values (
    auth.uid(), trim(p_role_required), p_start, p_end, p_pay_rate_kobo,
    round(p_pay_rate_kobo * 0.1)::integer,
    nullif(trim(coalesce(p_requirements, '')), ''),
    v_facility.city, 'open', null
  )
  returning id into v_id;

  if p_invite_specialty is not null then
    v_invited := coalesce(public.notify_nearby_for_shift(v_id, p_invite_specialty), 0);
  end if;

  return jsonb_build_object('shift_id', v_id, 'invited', v_invited);
end;
$$;

revoke all on function public.post_shift(text, timestamptz, timestamptz, integer, text, professional_specialty) from public, anon;
grant execute on function public.post_shift(text, timestamptz, timestamptz, integer, text, professional_specialty) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. fulfil_bid_payment (service_role only, called by verify-payment)
-- ---------------------------------------------------------------------------
create or replace function public.fulfil_bid_payment(
  p_bid_id      uuid,
  p_facility_id uuid,
  p_reference   text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bid   public.bids%rowtype;
  v_shift public.shifts%rowtype;
begin
  select * into v_bid from public.bids where id = p_bid_id;
  if not found then
    raise exception 'Application not found';
  end if;

  select * into v_shift from public.shifts where id = v_bid.shift_id for update;
  if not found or v_shift.facility_id is distinct from p_facility_id then
    raise exception 'Application not found';
  end if;

  -- Same payment arriving twice: report the shift it already booked.
  if v_shift.paystack_reference = p_reference and v_bid.status = 'accepted' then
    return v_shift.id;
  end if;

  if v_shift.paystack_reference is not null then
    raise exception 'This job has already been paid for';
  end if;
  if v_shift.status <> 'open' then
    raise exception 'This job is no longer open';
  end if;
  if v_bid.status <> 'pending' then
    raise exception 'This application is no longer available';
  end if;
  if v_shift.start_time < now() then
    raise exception 'This job has already started';
  end if;

  update public.shifts set paystack_reference = p_reference where id = v_shift.id;

  -- Same steps as accept_bid: accept this bid (INV-03 overlap check fires),
  -- cancel the rest, and fill the shift.
  update public.bids set status = 'accepted' where id = p_bid_id;
  update public.bids
    set status = 'cancelled'
    where shift_id = v_shift.id and id <> p_bid_id and status = 'pending';
  update public.shifts set status = 'filled' where id = v_shift.id;

  return v_shift.id;
end;
$$;

revoke all on function public.fulfil_bid_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.fulfil_bid_payment(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. accept_bid: refuse unpaid shifts. Same as 015 plus the payment check.
-- ---------------------------------------------------------------------------
create or replace function public.accept_bid(p_bid_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift_id     uuid;
  v_facility_id  uuid;
  v_bid_status   bid_status;
  v_shift_status shift_status;
  v_reference    text;
begin
  select b.shift_id, b.status, s.facility_id, s.status, s.paystack_reference
    into v_shift_id, v_bid_status, v_facility_id, v_shift_status, v_reference
  from public.bids b
  join public.shifts s on s.id = b.shift_id
  where b.id = p_bid_id;

  if not found then
    raise exception 'Bid not found';
  end if;

  if v_facility_id is distinct from auth.uid() then
    raise exception 'Only the facility that posted the shift may accept a bid';
  end if;

  -- Shifts posted after 045 are unpaid until a bid is accepted. Those are accepted
  -- through payment (verify-payment), never directly.
  if v_reference is null then
    raise exception 'Pay to accept this application';
  end if;

  if v_bid_status <> 'pending' then
    raise exception 'Only a pending bid can be accepted';
  end if;

  if v_shift_status <> 'open' then
    raise exception 'Bids can only be accepted while the shift is open';
  end if;

  update public.bids set status = 'accepted' where id = p_bid_id;

  update public.bids
    set status = 'cancelled'
    where shift_id = v_shift_id and id <> p_bid_id and status = 'pending';

  update public.shifts set status = 'filled' where id = v_shift_id;
end;
$$;

revoke all on function public.accept_bid(uuid) from public, anon;
grant execute on function public.accept_bid(uuid) to authenticated;
