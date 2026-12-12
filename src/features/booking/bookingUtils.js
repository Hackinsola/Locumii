// Shared helpers for real booking requests (migration 044). Times are Lagos time:
// Nigeria has no daylight saving, so a fixed +01:00 offset is exact.
//
// Slots match the server (private.is_free_for): a day shift runs 08:00–20:00, a
// night shift 20:00–08:00 the next morning.

export const ROLE_TABS = [
  { key: 'doctor', label: 'Doctors', plural: 'doctors', single: 'doctor', defaultRole: 'Medical officer' },
  { key: 'nurse', label: 'Nurses', plural: 'nurses', single: 'nurse', defaultRole: 'Registered nurse' },
  { key: 'pharmacist', label: 'Pharmacy', plural: 'pharmacists', single: 'pharmacist', defaultRole: 'Pharmacist' },
  {
    key: 'medical_lab_scientist',
    label: 'Lab',
    plural: 'lab scientists',
    single: 'lab scientist',
    defaultRole: 'Medical lab scientist',
  },
];

export const SPECIALTY_LABEL = {
  doctor: 'Doctor',
  nurse: 'Nurse',
  pharmacist: 'Pharmacist',
  medical_lab_scientist: 'Lab scientist',
};

export const TRAVEL_RADII_KM = [5, 8, 10, 15];
export const ACCEPT_WINDOW_HOURS = 2;
export const PAY_WINDOW_HOURS = 2;
export const DEFAULT_OFFER_KOBO = 2000000; // ₦20,000 when the professional set no minimum

export const WEEK = [
  ['mon', 'Mon'],
  ['tue', 'Tue'],
  ['wed', 'Wed'],
  ['thu', 'Thu'],
  ['fri', 'Fri'],
  ['sat', 'Sat'],
  ['sun', 'Sun'],
];

const LAGOS_OFFSET = '+01:00';
const DOW_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// yyyy-mm-dd for "today" in Lagos, shifted by `addDays`.
export function lagosDateKey(addDays = 0, from = new Date()) {
  const lagos = new Date(from.getTime() + 60 * 60 * 1000);
  lagos.setUTCDate(lagos.getUTCDate() + addDays);
  return lagos.toISOString().slice(0, 10);
}

// Current hour in Lagos (0–23).
export function lagosHour(from = new Date()) {
  return new Date(from.getTime() + 60 * 60 * 1000).getUTCHours();
}

// Start and end Date for a day or night slot on a Lagos calendar date.
export function slotWindow(dateKey, slot) {
  if (slot === 'day') {
    return {
      start: new Date(`${dateKey}T08:00:00${LAGOS_OFFSET}`),
      end: new Date(`${dateKey}T20:00:00${LAGOS_OFFSET}`),
    };
  }
  const start = new Date(`${dateKey}T20:00:00${LAGOS_OFFSET}`);
  return { start, end: new Date(start.getTime() + 12 * 60 * 60 * 1000) };
}

// The soonest slot that still starts at least 30 minutes from now: tonight by
// default, tomorrow's day shift once it is too late for tonight.
export function defaultWhen(now = new Date()) {
  const tonight = slotWindow(lagosDateKey(0, now), 'night');
  if (tonight.start.getTime() - now.getTime() >= 30 * 60 * 1000) {
    return { date: lagosDateKey(0, now), slot: 'night' };
  }
  return { date: lagosDateKey(1, now), slot: 'day' };
}

// The next seven Lagos dates as chips: Today, Tomorrow, then weekday names.
export function upcomingDates(now = new Date()) {
  return Array.from({ length: 7 }, (_, index) => {
    const key = lagosDateKey(index, now);
    const date = new Date(`${key}T12:00:00${LAGOS_OFFSET}`);
    const label =
      index === 0
        ? 'Today'
        : index === 1
          ? 'Tomorrow'
          : date.toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', timeZone: 'Africa/Lagos' });
    return { key, label };
  });
}

// "Sat night", "Today day", used in headings.
export function whenLabel(dateKey, slot, now = new Date()) {
  const today = lagosDateKey(0, now);
  const tomorrow = lagosDateKey(1, now);
  const slotWord = slot === 'day' ? 'day' : 'night';
  if (dateKey === today) {
    return slot === 'night' ? 'tonight' : 'today (day)';
  }
  if (dateKey === tomorrow) {
    return `tomorrow ${slotWord}`;
  }
  const date = new Date(`${dateKey}T12:00:00${LAGOS_OFFSET}`);
  const day = date.toLocaleDateString('en-NG', { weekday: 'short', timeZone: 'Africa/Lagos' });
  return `${day} ${slotWord}`;
}

// "Sat 12 Dec · 8pm – 8am" for a shift window.
export function formatShiftWindow(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const day = s.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Lagos',
  });
  const time = (date) =>
    date
      .toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' })
      .replace(':00', '')
      .replace(' ', '')
      .toLowerCase();
  return `${day} · ${time(s)} – ${time(e)}`;
}

// The weekday key ('mon'…) for a Lagos date key.
export function dayKeyForDate(dateKey) {
  const date = new Date(`${dateKey}T12:00:00${LAGOS_OFFSET}`);
  return DOW_KEYS[date.getUTCDay()];
}

// Normalises stored shift_slots onto all seven days.
export function normalizeSlots(stored) {
  const result = {};
  for (const [key] of WEEK) {
    result[key] = {
      day: Boolean(stored?.[key]?.day),
      night: Boolean(stored?.[key]?.night),
    };
  }
  return result;
}

// Tonight's cut-off for "Available tonight": 8am tomorrow, Lagos time.
export function tonightUntil(now = new Date()) {
  const key = lagosHour(now) < 8 ? lagosDateKey(0, now) : lagosDateKey(1, now);
  return new Date(`${key}T08:00:00${LAGOS_OFFSET}`);
}

// Status as the user should see it: a request whose window passed reads as
// expired even before the server marks it (it does so on the next write).
export function effectiveStatus(request, now = Date.now()) {
  if (!request) {
    return null;
  }
  if (request.status === 'requested' && new Date(request.accept_by).getTime() < now) {
    return 'expired';
  }
  if (
    request.status === 'accepted' &&
    request.pay_by &&
    new Date(request.pay_by).getTime() + 30 * 60 * 1000 < now
  ) {
    return 'expired';
  }
  return request.status;
}

// "1h 24m left" / "12m left" for a deadline.
export function timeLeft(deadline, now = Date.now()) {
  const ms = new Date(deadline).getTime() - now;
  if (ms <= 0) {
    return 'time is up';
  }
  const minutes = Math.ceil(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m left` : `${rest}m left`;
}

// "Mar 2027" for a licence expiry date, or null.
export function monthYear(value) {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleDateString('en-NG', { month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
}

// Turns a Supabase / Postgres error into the sentence the RPC raised.
// True when an error only means the booking tables or functions from migration
// 044 are not in this Supabase project yet (PostgREST: table or function not in
// the schema cache; Postgres: undefined table, function or column).
const NOT_SET_UP_CODES = new Set(['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42883', '42703']);

export function isNotSetUp(error) {
  if (!error) {
    return false;
  }
  if (NOT_SET_UP_CODES.has(error.code)) {
    return true;
  }
  return /schema cache|does not exist/i.test(error.message ?? '');
}

export const NOT_SET_UP_MESSAGE =
  'Nearby booking switches on once the latest Locumii database update is applied.';

export function errorMessage(error, fallback) {
  if (isNotSetUp(error)) {
    return NOT_SET_UP_MESSAGE;
  }
  const text = error?.message ?? '';
  return text.length > 0 && text.length < 200 ? text : fallback;
}
