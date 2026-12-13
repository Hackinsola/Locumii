-- 047: Expire unfilled shifts once their start time passes.
--
-- Before this, an open shift that nobody was booked on stayed open (and in the
-- professionals' feed) forever. Now:
--   1. Professionals only see open shifts that haven't started, and can't bid on
--      a shift that has started or isn't open.
--   2. Every 15 minutes, open shifts whose start time has passed are closed
--      (status 'cancelled', expired_at set) and their pending bids are closed,
--      which sends those professionals the usual "Bid not selected" notice.
--      Pending bids left on shifts the facility cancelled are closed too.
--   3. A one-time cleanup closes what is already stale, without notifying anyone.
-- Shifts paid for at posting (a real Paystack reference, from before 045) are
-- skipped: closing them needs a refund, which the cancel-shift function handles.

-- 1. Record why a shift closed, so the facility can see "Expired, not filled".
alter table public.shifts add column if not exists expired_at timestamptz;

comment on column public.shifts.expired_at is
  'Set when an open shift was closed automatically because its start time passed with nobody booked.';

-- 2. Professionals only see open shifts that have not started yet.
drop policy if exists shifts_select_visible on public.shifts;
create policy shifts_select_visible on public.shifts
  for select to authenticated
  using (
    (status = 'open'::shift_status and start_time > now())
    or facility_id = (select auth.uid())
    or (select is_admin())
    or private.has_bid_on_shift(id)
  );

-- 3. No new bids on a shift that has started or is no longer open.
create or replace function public.enforce_bid_on_open_future_shift()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_status shift_status;
  v_start  timestamptz;
begin
  select status, start_time into v_status, v_start
  from public.shifts where id = new.shift_id;
  if v_status is distinct from 'open' then
    raise exception 'This shift is no longer open for bids';
  end if;
  if v_start <= now() then
    raise exception 'This shift has already started';
  end if;
  return new;
end;
$$;

drop trigger if exists bids_enforce_open_future_shift on public.bids;
create trigger bids_enforce_open_future_shift
  before insert on public.bids
  for each row execute function public.enforce_bid_on_open_future_shift();

-- 4. The expiry job.
create or replace function private.expire_unfilled_shifts()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_count integer;
begin
  with expired as (
    update public.shifts
       set status = 'cancelled', expired_at = now()
     where status = 'open'
       and start_time <= now()
       and (paystack_reference is null or paystack_reference like 'SIMULATED-%')
    returning id
  )
  select count(*) into v_count from expired;

  -- Close pending bids on every shift that is no longer open (just expired, or
  -- cancelled by the facility). The bids trigger sends "Bid not selected".
  update public.bids b
     set status = 'cancelled'
    from public.shifts s
   where s.id = b.shift_id
     and b.status = 'pending'
     and s.status = 'cancelled';

  return v_count;
end;
$$;

revoke all on function private.expire_unfilled_shifts() from public, anon, authenticated;

-- 5. One-time cleanup of what is already stale, without emailing anyone about
--    shifts from months ago.
alter table public.bids disable trigger bids_notify_status_change;
select private.expire_unfilled_shifts();
alter table public.bids enable trigger bids_notify_status_change;

-- 6. Run it every 15 minutes.
select cron.unschedule('expire-unfilled-shifts')
 where exists (select 1 from cron.job where jobname = 'expire-unfilled-shifts');
select cron.schedule(
  'expire-unfilled-shifts',
  '*/15 * * * *',
  $$select private.expire_unfilled_shifts();$$
);
