// verify-payment
// Called after the Paystack inline popup reports a successful charge. It verifies
// the charge SERVER-SIDE with Paystack (the client callback is never trusted),
// checks the amount against what is stored on the server, then books the shift.
//
// Pay after someone accepts (decision 2026-12-12, migration 045): posting a shift
// is free (post_shift RPC). The facility pays when it accepts someone, in one of
// two ways:
//   - `bidId`: accepting an application on a posted shift. The charge must equal
//     the shift's pay_rate_naira + facility_fee_naira (both stored at posting).
//     fulfil_bid_payment then records the reference and accepts the bid.
//   - `bookingRequestId` (044): paying for a Nearby request a professional has
//     accepted. fulfil_booking_request creates the shift and its accepted bid.
// If the charge is verified but the booking can no longer be made (the job filled,
// the window lapsed, the professional got booked elsewhere), the charge is refunded
// in full straight away instead of leaving the facility to contact support.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PAYSTACK_VERIFY_URL = 'https://api.paystack.co/transaction/verify/';
const PAYSTACK_REFUND_URL = 'https://api.paystack.co/refund';
const PAYSTACK_TIMEOUT_MS = 10000;
const FACILITY_FEE_RATE = 0.1; // 10% — keep in sync with src/constants/fees.js

// Verifies a Paystack charge server-side. Returns null when it is good, or an error
// Response to send back.
async function verifyCharge(
  paystackSecret: string,
  reference: string,
  expectedChargeKobo: number
): Promise<Response | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PAYSTACK_TIMEOUT_MS);
  let verify: { status?: boolean; data?: { status?: string; amount?: number } };
  try {
    const response = await fetch(PAYSTACK_VERIFY_URL + encodeURIComponent(reference), {
      headers: { Authorization: `Bearer ${paystackSecret}` },
      signal: controller.signal,
    });
    verify = await response.json();
  } catch (_error) {
    return json({ error: 'Could not verify the payment with Paystack. Please try again.' }, 502);
  } finally {
    clearTimeout(timeout);
  }
  if (!verify?.status || verify?.data?.status !== 'success') {
    return json({ error: 'Payment was not successful.' }, 402);
  }
  // The facility pays the shift rate + 10%, so the verified Paystack amount must
  // equal expectedChargeKobo exactly.
  if (Number(verify.data?.amount) !== expectedChargeKobo) {
    return json({ error: 'Paid amount does not match the shift rate plus the Locumii fee.' }, 402);
  }
  return null;
}

// Refunds a verified charge in full. Used when the money arrived but the booking
// could not be made, so the facility is not left out of pocket. Returns true when
// Paystack accepted the refund.
async function refundCharge(paystackSecret: string, reference: string): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PAYSTACK_TIMEOUT_MS);
  try {
    const response = await fetch(PAYSTACK_REFUND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${paystackSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ transaction: reference }),
      signal: controller.signal,
    });
    const refund = await response.json();
    return Boolean(refund?.status);
  } catch (_error) {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

// The booking could not be made after the charge was verified. Refund it (unless
// it was a test-mode payment, which charged nothing) and say what happened.
async function bookingFailed(
  paystackSecret: string,
  reference: string,
  simulated: boolean,
  reason: string
): Promise<Response> {
  if (simulated) {
    return json({ error: reason }, 409);
  }
  const refunded = await refundCharge(paystackSecret, reference);
  return json(
    refunded
      ? { error: `${reason} Your payment has been refunded in full.`, refunded: true }
      : { error: `${reason} We could not refund it automatically. Contact support.`, refunded: false },
    409
  );
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  const paystackSecret = Deno.env.get('PAYSTACK_SECRET_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!paystackSecret || !supabaseUrl || !serviceRoleKey || !anonKey) {
    return json({ error: 'Payments are not configured on the server.' }, 500);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }

  const reference = payload.reference;
  // DEV-ONLY: the client may ask to post without a charge. Honoured only while the
  // PAYMENTS_SIMULATE Edge secret is 'true' (same switch as release-payment's
  // simulated payouts). NEVER set in production: shifts would post unpaid.
  const simulateRequested = payload.simulate === true;
  const simulateEnabled = Deno.env.get('PAYMENTS_SIMULATE') === 'true';
  if (simulateRequested && !simulateEnabled) {
    // Tell the client to fall back to the real Paystack popup.
    return json({ success: false, simulationDisabled: true }, 200);
  }
  if (typeof reference !== 'string' || reference.length === 0) {
    return json({ error: 'Missing payment reference.' }, 400);
  }
  if (simulateRequested && !reference.startsWith('SIMULATED-')) {
    return json({ error: 'Simulated posts must use a SIMULATED- reference.' }, 400);
  }

  // Identify the caller from their JWT; only a facility may pay or post a shift.
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return json({ error: 'Not authenticated.' }, 401);
  }
  const user = userData.user;
  if ((user.app_metadata as Record<string, unknown> | undefined)?.role !== 'facility') {
    return json({ error: 'Only facilities can pay for shifts.' }, 403);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // --- Paying for an accepted booking request -----------------------------------
  const bookingRequestId = payload.bookingRequestId;
  if (bookingRequestId !== undefined) {
    if (typeof bookingRequestId !== 'string' || bookingRequestId.length === 0) {
      return json({ error: 'Invalid booking request.' }, 400);
    }
    const { data: request, error: requestError } = await adminClient
      .from('booking_requests')
      .select('id, facility_id, status, pay_rate_naira, shift_id')
      .eq('id', bookingRequestId)
      .maybeSingle();
    if (requestError || !request || request.facility_id !== user.id) {
      return json({ error: 'Booking request not found.' }, 404);
    }
    if (request.status === 'paid' && request.shift_id) {
      return json({ success: true, shiftId: request.shift_id, duplicate: true }, 200);
    }
    if (request.status !== 'accepted') {
      return json({ error: 'This request is no longer waiting for payment.' }, 409);
    }

    const requestFeeKobo = Math.round(request.pay_rate_naira * FACILITY_FEE_RATE);
    const requestChargeKobo = request.pay_rate_naira + requestFeeKobo;

    const { data: existingShift } = await adminClient
      .from('shifts')
      .select('id')
      .eq('paystack_reference', reference)
      .maybeSingle();
    if (existingShift) {
      return json({ success: true, shiftId: existingShift.id, duplicate: true }, 200);
    }

    if (!simulateRequested) {
      const failure = await verifyCharge(paystackSecret, reference, requestChargeKobo);
      if (failure) {
        return failure;
      }
    }

    const { data: shiftId, error: fulfilError } = await adminClient.rpc('fulfil_booking_request', {
      p_request_id: request.id,
      p_facility_id: user.id,
      p_reference: reference,
      p_facility_fee: requestFeeKobo,
    });
    if (fulfilError || !shiftId) {
      return bookingFailed(
        paystackSecret,
        reference,
        simulateRequested,
        fulfilError?.message ?? 'The booking could not be completed.'
      );
    }
    return json({ success: true, shiftId, simulated: simulateRequested }, 200);
  }

  // --- Accepting an application on a posted shift ---------------------------
  const bidId = payload.bidId;
  if (typeof bidId !== 'string' || bidId.length === 0) {
    // Posting no longer goes through here: it is free (post_shift RPC, 045).
    return json({ error: 'Missing application to pay for.' }, 400);
  }
  const { data: bid, error: bidError } = await adminClient
    .from('bids')
    .select('id, status, shift_id, shifts(id, facility_id, status, pay_rate_naira, facility_fee_naira, paystack_reference)')
    .eq('id', bidId)
    .maybeSingle();
  const bidShift = Array.isArray(bid?.shifts) ? bid?.shifts[0] : bid?.shifts;
  if (bidError || !bid || !bidShift || bidShift.facility_id !== user.id) {
    return json({ error: 'Application not found.' }, 404);
  }
  if (bidShift.paystack_reference === reference && bid.status === 'accepted') {
    return json({ success: true, shiftId: bidShift.id, duplicate: true }, 200);
  }
  if (bidShift.paystack_reference) {
    return json({ error: 'This job has already been paid for.' }, 409);
  }
  if (bidShift.status !== 'open' || bid.status !== 'pending') {
    return json({ error: 'This application is no longer available.' }, 409);
  }

  // One Paystack payment books one shift: a reference already used elsewhere can
  // never pay for this application too.
  const { data: usedBy } = await adminClient
    .from('shifts')
    .select('id')
    .eq('paystack_reference', reference)
    .maybeSingle();
  if (usedBy) {
    return json({ error: 'This payment has already been used.' }, 409);
  }

  // What the facility pays: the rate + the fee, both fixed when the shift was posted.
  const bidChargeKobo = bidShift.pay_rate_naira + bidShift.facility_fee_naira;
  if (!simulateRequested) {
    const failure = await verifyCharge(paystackSecret, reference, bidChargeKobo);
    if (failure) {
      return failure;
    }
  }

  const { data: bookedShiftId, error: bookError } = await adminClient.rpc('fulfil_bid_payment', {
    p_bid_id: bid.id,
    p_facility_id: user.id,
    p_reference: reference,
  });
  if (bookError || !bookedShiftId) {
    return bookingFailed(
      paystackSecret,
      reference,
      simulateRequested,
      bookError?.message ?? 'The booking could not be completed.'
    );
  }
  return json({ success: true, shiftId: bookedShiftId, simulated: simulateRequested }, 200);
});
