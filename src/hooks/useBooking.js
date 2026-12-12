import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { openPaystackPopup } from '@/lib/paystack';
import { calculateFacilityTotal } from '@/utils/money';

// Data access for availability-first booking (migration 044): the user's private
// map point, the nearby search, booking requests and the professional's booking
// availability. Every write that changes a request goes through an RPC that checks
// the caller and the deadlines server-side.

// --- Location ---------------------------------------------------------------

// Rounded to 3 decimals (about 110 m): enough for "3.4 km away", not a front door.
function roundCoord(value) {
  return Math.round(value * 1000) / 1000;
}

function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share a location. Try another browser or your phone.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      (positionError) => {
        const messages = {
          1: 'Location permission was turned off. Allow it in your browser settings and try again.',
          2: 'Your location could not be found. Try again in a moment.',
          3: 'Finding your location took too long. Try again.',
        };
        reject(new Error(messages[positionError.code] ?? 'Your location could not be found.'));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 }
    );
  });
}

// The signed-in user's saved location (owner-only table) and a "use my current
// location" action.
export function useMyLocation() {
  const userId = useAuthStore((state) => state.userId);
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const fetchLocation = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const { data, error: fetchError } = await supabase
      .from('user_locations')
      .select('latitude, longitude, updated_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (fetchError) {
      setError(fetchError);
    } else {
      setLocation(data);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLocation();
  }, [fetchLocation]);

  const saveFromDevice = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      if (!userId) {
        throw new Error('You must be signed in.');
      }
      const coords = await currentPosition();
      const row = {
        user_id: userId,
        latitude: roundCoord(coords.latitude),
        longitude: roundCoord(coords.longitude),
      };
      const { data, error: saveError } = await supabase
        .from('user_locations')
        .upsert(row, { onConflict: 'user_id' })
        .select('latitude, longitude, updated_at')
        .single();
      if (saveError) {
        throw saveError;
      }
      setLocation(data);
      return { error: null };
    } catch (caught) {
      setError(caught);
      return { error: caught };
    } finally {
      setSaving(false);
    }
  }, [userId]);

  return { location, loading, saving, error, saveFromDevice, refetch: fetchLocation };
}

// --- Nearby search ----------------------------------------------------------

// Verified, available professionals near the signed-in facility. `start`/`end`
// are Dates for the shift being filled; results come sorted free-first, nearest.
export function useNearbyProfessionals({ specialty, start, end, radiusKm, enabled = true }) {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const startIso = start ? start.toISOString() : null;
  const endIso = end ? end.toISOString() : null;

  const fetchNearby = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc('nearby_professionals', {
      p_specialty: specialty ?? null,
      p_start: startIso,
      p_end: endIso,
      p_radius_km: radiusKm ?? 15,
    });
    if (rpcError) {
      setError(rpcError);
      setPeople([]);
    } else {
      setError(null);
      setPeople(data ?? []);
    }
    setLoading(false);
  }, [enabled, specialty, startIso, endIso, radiusKm]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchNearby();
  }, [fetchNearby]);

  return { people, loading, error, refetch: fetchNearby };
}

// One professional as the facility sees them on the request screen (distance,
// rate, licence). Null when they are not visible to this facility.
export function useNearbyProfessional(professionalId, { start, end } = {}) {
  const [person, setPerson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const startIso = start ? start.toISOString() : null;
  const endIso = end ? end.toISOString() : null;

  const fetchPerson = useCallback(async () => {
    if (!professionalId) {
      setLoading(false);
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('nearby_professionals', {
      p_specialty: null,
      p_start: startIso,
      p_end: endIso,
      p_radius_km: 50,
      p_professional_id: professionalId,
    });
    if (rpcError) {
      setError(rpcError);
    } else {
      setError(null);
      setPerson(data?.[0] ?? null);
    }
    setLoading(false);
  }, [professionalId, startIso, endIso]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchPerson();
  }, [fetchPerson]);

  return { person, loading, error, refetch: fetchPerson };
}

// --- Booking requests ---------------------------------------------------------

const REQUEST_COLUMNS =
  'id, facility_id, professional_id, role_required, start_time, end_time, pay_rate_naira, requirements, city, distance_km, status, accept_by, pay_by, responded_at, paid_at, shift_id, created_at';

// Requests the signed-in facility has sent, newest first, with the professional's
// public details. `pollMs` re-reads while someone is waiting on an answer.
export function useFacilityBookingRequests({ professionalId, pollMs } = {}) {
  const userId = useAuthStore((state) => state.userId);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchRequests = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    let query = supabase
      .from('booking_requests')
      .select(`${REQUEST_COLUMNS}, professional_profiles ( full_name, specialty, years_experience, avatar_path, phone )`)
      .eq('facility_id', userId)
      .order('created_at', { ascending: false })
      .range(0, 29);
    if (professionalId) {
      query = query.eq('professional_id', professionalId);
    }
    const { data, error: fetchError } = await query;
    if (fetchError) {
      setError(fetchError);
    } else {
      setError(null);
      setRequests(data ?? []);
    }
    setLoading(false);
  }, [userId, professionalId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRequests();
    if (!pollMs) {
      return undefined;
    }
    const timer = setInterval(fetchRequests, pollMs);
    return () => clearInterval(timer);
  }, [fetchRequests, pollMs]);

  return { requests, loading, error, refetch: fetchRequests };
}

// Requests sent to the signed-in professional, newest first, with the facility's
// public details.
export function useProfessionalBookingRequests({ pollMs } = {}) {
  const userId = useAuthStore((state) => state.userId);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchRequests = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const { data, error: fetchError } = await supabase
      .from('booking_requests')
      .select(`${REQUEST_COLUMNS}, facility_profiles ( facility_name, facility_type, address, city )`)
      .eq('professional_id', userId)
      .order('created_at', { ascending: false })
      .range(0, 29);
    if (fetchError) {
      setError(fetchError);
    } else {
      setError(null);
      setRequests(data ?? []);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRequests();
    if (!pollMs) {
      return undefined;
    }
    const timer = setInterval(fetchRequests, pollMs);
    return () => clearInterval(timer);
  }, [fetchRequests, pollMs]);

  return { requests, loading, error, refetch: fetchRequests };
}

// Create / answer / cancel / pay. Each returns { error } (and data where useful).
export function useBookingActions() {
  const email = useAuthStore((state) => state.session?.user?.email ?? null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (fn) => {
    setBusy(true);
    try {
      return await fn();
    } catch (caught) {
      return { error: caught };
    } finally {
      setBusy(false);
    }
  }, []);

  const createRequest = useCallback(
    ({ professionalId, roleRequired, start, end, payRateKobo, requirements }) =>
      run(async () => {
        const { data, error } = await supabase.rpc('create_booking_request', {
          p_professional_id: professionalId,
          p_role_required: roleRequired,
          p_start: start.toISOString(),
          p_end: end.toISOString(),
          p_pay_rate_kobo: payRateKobo,
          p_requirements: requirements || null,
        });
        return { data, error };
      }),
    [run]
  );

  const respond = useCallback(
    (requestId, accept) =>
      run(async () => {
        const { data, error } = await supabase.rpc('respond_booking_request', {
          p_request_id: requestId,
          p_accept: accept,
        });
        return { data, error };
      }),
    [run]
  );

  const cancel = useCallback(
    (requestId) =>
      run(async () => {
        const { error } = await supabase.rpc('cancel_booking_request', { p_request_id: requestId });
        return { error };
      }),
    [run]
  );

  // Pays for an accepted request. Test mode first (server PAYMENTS_SIMULATE), then
  // the Paystack popup; the server re-checks the amount against the stored request.
  const pay = useCallback(
    (request) =>
      new Promise((resolve) => {
        setBusy(true);
        const finish = (result) => {
          setBusy(false);
          resolve(result);
        };
        const confirm = async (reference, simulate) => {
          const { data, error } = await supabase.functions.invoke('verify-payment', {
            body: { reference, bookingRequestId: request.id, simulate },
          });
          if (error) {
            return { error };
          }
          if (data?.simulationDisabled) {
            return { simulationDisabled: true };
          }
          if (!data?.success) {
            return { error: new Error(data?.error ?? 'Payment could not be verified.') };
          }
          return { shiftId: data.shiftId };
        };

        (async () => {
          const simulated = await confirm(`SIMULATED-locumii-${crypto.randomUUID()}`, true);
          if (simulated.shiftId || simulated.error) {
            finish(simulated);
            return;
          }
          const reference = `locumii-${crypto.randomUUID()}`;
          try {
            openPaystackPopup({
              email,
              amountKobo: calculateFacilityTotal(request.pay_rate_naira),
              reference,
              onSuccess: async (response) => {
                const result = await confirm(response?.reference ?? reference, false);
                finish(
                  result.error
                    ? {
                        error: new Error(
                          `${result.error.message} If you were charged, contact support before trying again.`
                        ),
                      }
                    : result
                );
              },
              onClose: () => finish({ error: new Error('Payment cancelled. The shift is not secured yet.') }),
            });
          } catch (caught) {
            finish({ error: caught });
          }
        })();
      }),
    [email]
  );

  return { createRequest, respond, cancel, pay, busy };
}

// --- Professional booking availability ---------------------------------------

const AVAILABILITY_COLUMNS =
  'user_id, specialty, is_verified, available_for_locum, availability, preferred_cities, shift_slots, available_tonight_until, travel_radius_km, min_rate_naira';

export function useBookingAvailability() {
  const userId = useAuthStore((state) => state.userId);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const fetchProfile = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const { data, error: fetchError } = await supabase
      .from('professional_profiles')
      .select(AVAILABILITY_COLUMNS)
      .eq('user_id', userId)
      .maybeSingle();
    if (fetchError) {
      setError(fetchError);
    } else {
      setProfile(data);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchProfile();
  }, [fetchProfile]);

  const save = useCallback(
    async (patch) => {
      setSaving(true);
      try {
        const { data, error: saveError } = await supabase
          .from('professional_profiles')
          .update(patch)
          .eq('user_id', userId)
          .select(AVAILABILITY_COLUMNS)
          .maybeSingle();
        if (saveError) {
          throw saveError;
        }
        if (!data) {
          throw new Error('No profile found. Finish your profile first.');
        }
        setProfile(data);
        return { error: null };
      } catch (caught) {
        return { error: caught };
      } finally {
        setSaving(false);
      }
    },
    [userId]
  );

  return { profile, loading, saving, error, save };
}
