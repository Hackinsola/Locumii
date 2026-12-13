-- 043_two_sided_fee.sql
-- Two-sided platform fee (decision 2026-12-12): Locumii takes 10% from the
-- facility (added on top of the shift rate at posting) and 10% from the
-- professional (deducted at payout). On a ₦20,000 shift the facility pays
-- ₦22,000 and the professional receives ₦18,000.
--
-- Money note: like every other money column here, the new columns hold INTEGER
-- amounts in KOBO despite the _naira name (see 006 / 009).
--
-- APPLY THIS BEFORE deploying the updated verify-payment / release-payment Edge
-- Functions or the frontend that reads these columns.

-- 1. The facility fee actually charged at posting, recorded per shift by
--    verify-payment. Shifts posted before this change keep 0 (the facility paid
--    the shift rate only), so release-payment records them correctly.
alter table public.shifts
  add column if not exists facility_fee_naira integer not null default 0
  check (facility_fee_naira >= 0);

comment on column public.shifts.facility_fee_naira is
  'Facility-side platform fee charged on top of pay_rate_naira at posting, integer kobo despite the _naira name.';

-- 2. The ledger keeps both sides of the fee. commission_naira stays the
--    professional-side fee (gross - net); facility_fee_naira is the new side.
alter table public.transactions
  add column if not exists facility_fee_naira integer not null default 0
  check (facility_fee_naira >= 0);

comment on column public.transactions.facility_fee_naira is
  'Facility-side platform fee for the shift, integer kobo. Facility paid gross_amount_naira + facility_fee_naira.';

-- 3. Lock the money columns on a shift. The broad shifts_update_own policy lets a
--    facility update its own shift row; without this guard a facility could raise
--    pay_rate_naira after paying, and release-payment would pay out more than was
--    collected. Only server code (service_role / postgres) may change them.
create or replace function public.guard_shift_money_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (
          new.pay_rate_naira     is distinct from old.pay_rate_naira
       or new.facility_fee_naira is distinct from old.facility_fee_naira
       or new.paystack_reference is distinct from old.paystack_reference
     ) then
    raise exception 'Shift pay rate, fee and payment reference cannot be changed after posting';
  end if;
  return new;
end;
$$;

drop trigger if exists shifts_guard_money_columns on public.shifts;
create trigger shifts_guard_money_columns
  before update on public.shifts
  for each row execute function public.guard_shift_money_columns();
