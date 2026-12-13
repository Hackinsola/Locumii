import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { selectWithFallback } from '@/lib/schemaFallback';

const SHIFT_SELECT =
  'id, facility_id, role_required, start_time, end_time, pay_rate_naira, requirements, city, status, facility_profiles ( facility_name, address, avg_rating, state )';
// Same columns, but the facility join is an inner join so a filter on the
// facility's state (facility_profiles.state) drops shifts from other states.
const SHIFT_SELECT_BY_STATE = SHIFT_SELECT.replace('facility_profiles (', 'facility_profiles!inner (');
const PAGE_SIZE = 20;

// Shift creation goes through the post_shift RPC (usePostShift in
// hooks/usePayments.js). Posting is free; the facility pays when it accepts someone. The old client-side useCreateShift was
// removed when payment-gating was added (Feature-specs/09-payments.md).

// Browses open shifts (RLS exposes status='open' to any authenticated user),
// filtered by state (the posting facility's state) / city / role substring / date /
// minimum pay (kobo), paginated with a
// Load More cursor. hasMore is true while the last page came back full.
export function useOpenShifts({ state, city, role, date, minPayKobo }) {
  const [shifts, setShifts] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchPage = useCallback(
    async (pageIndex, replace) => {
      try {
        let query = supabase
          .from('shifts')
          .select(state ? SHIFT_SELECT_BY_STATE : SHIFT_SELECT)
          .eq('status', 'open')
          // A shift that has started can no longer be booked, so it leaves the feed
          // straight away (the expiry job closes it within 15 minutes).
          .gt('start_time', new Date().toISOString());
        if (state) {
          query = query.eq('facility_profiles.state', state);
        }
        if (city) {
          query = query.eq('city', city);
        }
        if (role) {
          query = query.ilike('role_required', `%${role}%`);
        }
        if (minPayKobo) {
          query = query.gte('pay_rate_naira', minPayKobo);
        }
        if (date) {
          const dayStart = new Date(date);
          dayStart.setHours(0, 0, 0, 0);
          const dayEnd = new Date(date);
          dayEnd.setHours(23, 59, 59, 999);
          query = query
            .gte('start_time', dayStart.toISOString())
            .lte('start_time', dayEnd.toISOString());
        }
        const from = pageIndex * PAGE_SIZE;
        const { data, error: fetchError } = await query
          .order('start_time', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);
        if (fetchError) {
          throw fetchError;
        }
        const rows = data ?? [];
        setShifts((prev) => (replace ? rows : [...prev, ...rows]));
        setPage(pageIndex);
        setHasMore(rows.length === PAGE_SIZE);
        setError(null);
      } catch (caught) {
        setError(caught);
      } finally {
        setLoading(false);
      }
    },
    [state, city, role, date, minPayKobo]
  );

  useEffect(() => {
    // Filters changed (or first mount): fetch the first page and replace. State
    // updates happen after the await inside fetchPage, not synchronously here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchPage(0, true);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    setLoading(true);
    fetchPage(page + 1, false);
  }, [page, fetchPage]);

  return { shifts, loading, error, hasMore, loadMore };
}

// Cancels one of the facility's own open shifts via the cancel-shift Edge Function,
// which refunds the facility (collected amount minus Paystack fees) and then sets
// the shift cancelled — both server-side, since the refund needs the secret key.
export function useCancelShift() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const cancelShift = useCallback(async (shiftId) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('cancel-shift', {
        body: { shiftId },
      });
      if (invokeError) {
        throw invokeError;
      }
      if (!data?.success) {
        throw new Error(data?.error ?? 'Could not cancel the shift.');
      }
      return { error: null };
    } catch (caught) {
      setError(caught);
      return { error: caught };
    } finally {
      setLoading(false);
    }
  }, []);

  return { cancelShift, loading, error };
}

// The facility's own payment details for one of its shifts: whether it has been
// paid (paystack_reference) and the fee fixed at posting. Kept out of SHIFT_SELECT
// so professionals' views never read the payment reference.
export function useShiftPaymentInfo(shiftId) {
  const [info, setInfo] = useState(null);

  const fetchInfo = useCallback(async () => {
    const { data } = await selectWithFallback(
      (select) => supabase.from('shifts').select(select).eq('id', shiftId).maybeSingle(),
      'pay_rate_naira, facility_fee_naira, paystack_reference',
      'facility_fee_naira'
    );
    setInfo(data ?? null);
  }, [shiftId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchInfo();
  }, [fetchInfo]);

  return { info, refetch: fetchInfo };
}

// Lists the current facility's own shifts (any status), newest first.
export function useFacilityShifts() {
  const facilityId = useAuthStore((state) => state.userId);
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchShifts = useCallback(async () => {
    try {
      const { data, error: fetchError } = await selectWithFallback(
        (select) =>
          supabase
            .from('shifts')
            .select(select)
            .eq('facility_id', facilityId)
            .order('start_time', { ascending: false })
            .range(0, PAGE_SIZE - 1),
        'id, role_required, start_time, end_time, pay_rate_naira, facility_fee_naira, city, status, paystack_reference, expired_at',
        'expired_at'
      );
      if (fetchError) {
        throw fetchError;
      }
      setShifts(data ?? []);
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [facilityId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchShifts();
  }, [fetchShifts]);

  return { shifts, loading, error, refetch: fetchShifts };
}

// Fetches aggregate counts of shifts by status for the current facility.
// Returns total count and counts per status to avoid undercounting when
// paginated shift lists are used for display.
export function useFacilityShiftStats() {
  const facilityId = useAuthStore((state) => state.userId);
  const [stats, setStats] = useState({ total: 0, filled: 0, completed: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchStats = useCallback(async () => {
    try {
      const { count: total, error: totalError } = await supabase
        .from('shifts')
        .select('*', { count: 'exact', head: true })
        .eq('facility_id', facilityId);
      if (totalError) {
        throw totalError;
      }

      const { count: filled, error: filledError } = await supabase
        .from('shifts')
        .select('*', { count: 'exact', head: true })
        .eq('facility_id', facilityId)
        .eq('status', 'filled');
      if (filledError) {
        throw filledError;
      }

      const { count: completed, error: completedError } = await supabase
        .from('shifts')
        .select('*', { count: 'exact', head: true })
        .eq('facility_id', facilityId)
        .eq('status', 'completed');
      if (completedError) {
        throw completedError;
      }

      setStats({ total: total ?? 0, filled: filled ?? 0, completed: completed ?? 0 });
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [facilityId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
}

// Fetches a single shift by id (open, or one the professional has bid on — both
// allowed by RLS). Returns null if not found / not visible.
export function useShift(shiftId) {
  const [shift, setShift] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchShift = useCallback(async () => {
    try {
      const { data, error: fetchError } = await supabase
        .from('shifts')
        .select(SHIFT_SELECT)
        .eq('id', shiftId)
        .maybeSingle();
      if (fetchError) {
        throw fetchError;
      }
      setShift(data);
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [shiftId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchShift();
  }, [fetchShift]);

  return { shift, loading, error, refetch: fetchShift };
}
