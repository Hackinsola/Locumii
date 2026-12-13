-- 046_withdraw_bid.sql
-- A professional can withdraw their own bid while it is still pending (before the
-- facility accepts or pays for it). The bid row is deleted, so they can bid on the
-- same shift again later (bids has one row per professional per shift) and no
-- "bid not selected" notification is sent. Nothing references bids by foreign key.
--
-- The shift row is locked first, the same lock fulfil_bid_payment and accept_bid
-- take, so a withdraw and a facility's payment for the same bid cannot interleave:
-- whichever runs second sees the other's result.

create or replace function public.withdraw_bid(p_bid_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bid public.bids%rowtype;
begin
  select * into v_bid from public.bids where id = p_bid_id;
  if not found or v_bid.professional_id is distinct from auth.uid() then
    raise exception 'Bid not found';
  end if;

  perform 1 from public.shifts where id = v_bid.shift_id for update;

  -- Re-read under the lock: the facility may have just accepted it.
  select * into v_bid from public.bids where id = p_bid_id;
  if not found then
    return;
  end if;
  if v_bid.status <> 'pending' then
    raise exception 'This bid can no longer be withdrawn';
  end if;

  delete from public.bids where id = p_bid_id;
end;
$$;

revoke all on function public.withdraw_bid(uuid) from public, anon;
grant execute on function public.withdraw_bid(uuid) to authenticated;
