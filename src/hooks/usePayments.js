import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { calculateNet } from '@/utils/money';
import { selectWithFallback } from '@/lib/schemaFallback';
import { openPaystackPopup } from '@/lib/paystack';

// The current professional's earnings: released payouts (RLS scopes transactions to
// shifts they worked), total earned, completed count, and a pending estimate (net
// of accepted bids on filled / in-progress shifts not yet paid out). One page.
export function useProfessionalEarnings() {
  const userId = useAuthStore((state) => state.userId);
  const [earnings, setEarnings] = useState({
    totalEarnedKobo: 0,
    pendingKobo: 0,
    completedCount: 0,
    transactions: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchEarnings = useCallback(async () => {
    try {
      const { data: released, error: releasedError } = await supabase
        .from('transactions')
        .select(
          'shift_id, status, gross_amount_naira, commission_naira, net_amount_naira, released_at, shifts ( role_required, start_time, facility_profiles ( facility_name ) )'
        )
        .eq('status', 'released')
        .order('released_at', { ascending: false })
        .range(0, 19);
      if (releasedError) {
        throw releasedError;
      }
      const rows = released ?? [];
      const totalEarnedKobo = rows.reduce((sum, row) => sum + (row.net_amount_naira ?? 0), 0);

      const { data: accepted, error: acceptedError } = await supabase
        .from('bids')
        .select('shifts ( pay_rate_naira, status )')
        .eq('professional_id', userId)
        .eq('status', 'accepted');
      if (acceptedError) {
        throw acceptedError;
      }
      const pendingKobo = (accepted ?? []).reduce((sum, bid) => {
        const shift = Array.isArray(bid.shifts) ? bid.shifts[0] : bid.shifts;
        if (shift && (shift.status === 'filled' || shift.status === 'in_progress')) {
          return sum + calculateNet(shift.pay_rate_naira ?? 0);
        }
        return sum;
      }, 0);

      setEarnings({
        totalEarnedKobo,
        pendingKobo,
        completedCount: rows.length,
        transactions: rows,
      });
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchEarnings();
  }, [fetchEarnings]);

  return { earnings, loading, error, refetch: fetchEarnings };
}

// The facility's transaction history (RLS scopes transactions to the facility's own
// shifts), with a spend summary. One page.
export function useFacilityTransactions() {
  const [transactions, setTransactions] = useState([]);
  const [summary, setSummary] = useState({ totalSpentKobo: 0, completedCount: 0, avgKobo: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTransactions = useCallback(async () => {
    try {
      const { data, error: fetchError } = await selectWithFallback(
        (select) =>
          supabase.from('transactions').select(select).order('created_at', { ascending: false }).range(0, 19),
        'shift_id, status, gross_amount_naira, commission_naira, facility_fee_naira, net_amount_naira, released_at, created_at, shifts ( role_required, start_time )',
        'facility_fee_naira'
      );
      if (fetchError) {
        throw fetchError;
      }
      const rows = data ?? [];
      const releasedRows = rows.filter((row) => row.status === 'released');
      // What the facility actually paid: the shift rate plus its 10% fee (0 on
      // shifts posted before the two-sided fee).
      const totalSpentKobo = releasedRows.reduce(
        (sum, row) => sum + (row.gross_amount_naira ?? 0) + (row.facility_fee_naira ?? 0),
        0
      );
      const completedCount = releasedRows.length;
      setTransactions(rows);
      setSummary({
        totalSpentKobo,
        completedCount,
        avgKobo: completedCount > 0 ? Math.round(totalSpentKobo / completedCount) : 0,
      });
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTransactions();
  }, [fetchTransactions]);

  return { transactions, summary, loading, error, refetch: fetchTransactions };
}

// Triggers the payout for a completed shift. Safe to call after either party's
// completion confirmation: the release-payment Edge Function re-checks that BOTH
// sides confirmed and pays at most once per shift (so a single-side confirm is a
// no-op that returns { ready: false }). Returns the function's result for the UI.
export function useReleasePayment() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const releasePayment = useCallback(async (shiftId) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('release-payment', {
        body: { shiftId },
      });
      if (invokeError) {
        throw invokeError;
      }
      return { result: data, error: null };
    } catch (caught) {
      setError(caught);
      // Non-2xx responses (needsBank / needsOtp / a declined transfer) arrive as a
      // FunctionsHttpError with the function's JSON body on `context`. Surface that
      // body as the result so callers can branch on needsBank etc. instead of only
      // seeing a generic failure.
      let body = null;
      if (caught?.context && typeof caught.context.json === 'function') {
        try {
          body = await caught.context.json();
        } catch {
          body = null;
        }
      }
      return { result: body, error: caught };
    } finally {
      setLoading(false);
    }
  }, []);

  return { releasePayment, loading, error };
}

// The payout ledger row for one shift (at most one — transactions.shift_id is
// unique). RLS limits reads to the shift's facility, the accepted professional,
// or an admin. Drives the payout status + retry affordance on completed shifts.
export function useShiftTransaction(shiftId) {
  const [transaction, setTransaction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTransaction = useCallback(async () => {
    try {
      const { data, error: fetchError } = await supabase
        .from('transactions')
        .select('id, status, net_amount_naira, released_at')
        .eq('shift_id', shiftId)
        .maybeSingle();
      if (fetchError) {
        throw fetchError;
      }
      setTransaction(data ?? null);
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [shiftId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTransaction();
  }, [fetchTransaction]);

  return { transaction, loading, error, refetch: fetchTransaction };
}

// The supported Nigerian banks (name + code) for the bank-linking select, fetched
// through the paystack-proxy Edge Function (secret key stays server-side).
export function useSupportedBanks() {
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchBanks = useCallback(async () => {
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('paystack-proxy', {
        body: { action: 'banks' },
      });
      if (invokeError) {
        throw invokeError;
      }
      if (!data?.banks) {
        throw new Error(data?.error ?? 'Could not load the bank list.');
      }
      setBanks(data.banks);
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchBanks();
  }, [fetchBanks]);

  return { banks, loading, error };
}

// Resolves an account number + bank code to the account holder's name (via
// Paystack, server-side). The professional confirms this before saving.
export function useResolveBankAccount() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const resolveAccount = useCallback(async ({ accountNumber, bankCode }) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('paystack-proxy', {
        body: { action: 'resolve', accountNumber, bankCode },
      });
      if (invokeError) {
        throw invokeError;
      }
      if (!data?.accountName) {
        throw new Error(data?.error ?? 'Could not verify the account.');
      }
      return { accountName: data.accountName, error: null };
    } catch (caught) {
      setError(caught);
      return { accountName: null, error: caught };
    } finally {
      setLoading(false);
    }
  }, []);

  return { resolveAccount, loading, error };
}

// Saves the verified bank account on the current professional's profile. Only
// done after a successful resolve. bank_account_number / bank_code are updatable
// by the owner (the guard trigger only protects is_verified / avg_rating).
export function useLinkBankAccount() {
  const userId = useAuthStore((state) => state.userId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const linkBankAccount = useCallback(
    async ({ accountNumber, bankCode }) => {
      setLoading(true);
      setError(null);
      try {
        const { error: updateError } = await supabase
          .from('professional_profiles')
          .update({ bank_account_number: accountNumber, bank_code: bankCode })
          .eq('user_id', userId);
        if (updateError) {
          throw updateError;
        }
        return { error: null };
      } catch (caught) {
        setError(caught);
        return { error: caught };
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  return { linkBankAccount, loading, error };
}

// Whether the current professional has a bank account linked, with only the last 4
// digits kept (the full number is sensitive — never stored client-side beyond this
// masked read; code-standards).
export function useOwnBankAccount() {
  const userId = useAuthStore((state) => state.userId);
  const [bank, setBank] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchBank = useCallback(async () => {
    try {
      const { data, error: fetchError } = await supabase
        .from('professional_profiles')
        .select('bank_account_number, bank_code')
        .eq('user_id', userId)
        .maybeSingle();
      if (fetchError) {
        throw fetchError;
      }
      if (data?.bank_account_number && data?.bank_code) {
        setBank({
          linked: true,
          bankCode: data.bank_code,
          accountLast4: String(data.bank_account_number).slice(-4),
        });
      } else {
        setBank({ linked: false });
      }
      setError(null);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchBank();
  }, [fetchBank]);

  return { bank, loading, error, refetch: fetchBank };
}

// Posts a shift for free through the post_shift RPC (045, pay after someone
// accepts). The server fixes the 10% facility fee at posting and, when
// inviteSpecialty is set, tells nearby free professionals of that specialty.
export function usePostShift() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const postShift = useCallback(async ({ shift, inviteSpecialty = null }) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('post_shift', {
        p_role_required: shift.roleRequired,
        p_start: shift.startTime,
        p_end: shift.endTime,
        p_pay_rate_kobo: shift.payRateKobo,
        p_requirements: shift.requirements || null,
        p_invite_specialty: inviteSpecialty,
      });
      if (rpcError) {
        throw rpcError;
      }
      return { shiftId: data?.shift_id ?? null, invited: data?.invited ?? 0, error: null };
    } catch (caught) {
      setError(caught);
      return { shiftId: null, invited: 0, error: caught };
    } finally {
      setLoading(false);
    }
  }, []);

  return { postShift, loading, error };
}

// Sends a payment to verify-payment and reads its answer. On an error the
// function's own message (for example "refunded in full") is in the response body,
// so it is read from there rather than shown as a generic failure.
export async function confirmPayment(body) {
  const { data, error } = await supabase.functions.invoke('verify-payment', { body });
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    return {
      error: new Error(details?.error ?? error.message ?? 'Payment could not be verified.'),
      refunded: details?.refunded ?? null,
    };
  }
  if (data?.simulationDisabled) {
    return { simulationDisabled: true };
  }
  if (!data?.success) {
    return { error: new Error(data?.error ?? 'Payment could not be verified.'), refunded: data?.refunded ?? null };
  }
  return { shiftId: data.shiftId };
}

// Accepts an application on a posted shift by paying for it. The facility pays the
// shift rate + the fee fixed at posting; verify-payment checks the charge with
// Paystack and only then accepts the bid (fulfil_bid_payment). Test mode first:
// while the server's PAYMENTS_SIMULATE flag is on this books without a charge;
// otherwise the Paystack popup opens. If the booking can no longer be made after a
// real charge, the server refunds it and says so.
export function usePayForBid() {
  const email = useAuthStore((state) => state.session?.user?.email ?? null);
  const [loading, setLoading] = useState(false);

  const payForBid = useCallback(
    ({ bidId, chargeKobo }) =>
      new Promise((resolve) => {
        setLoading(true);
        const finish = (result) => {
          setLoading(false);
          resolve(result);
        };
        const confirm = (reference, simulate) => confirmPayment({ reference, bidId, simulate });

        (async () => {
          const simulated = await confirm(`SIMULATED-locumii-${crypto.randomUUID()}`, true);
          if (!simulated.simulationDisabled) {
            finish(simulated);
            return;
          }
          const reference = `locumii-${crypto.randomUUID()}`;
          try {
            openPaystackPopup({
              email,
              amountKobo: chargeKobo,
              reference,
              onSuccess: async (response) => finish(await confirm(response?.reference ?? reference, false)),
              onClose: () => finish({ cancelled: true }),
            });
          } catch (caught) {
            finish({ error: caught });
          }
        })();
      }),
    [email]
  );

  return { payForBid, loading };
}
