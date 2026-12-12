// Example data for the availability-first booking screens (design: "Locumii
// Screens for Hospitals", Dec 2026). Every name, distance, rating and licence date
// here is made up and is shown with an "Example profiles" label. Real profiles
// replace this once the nearby search, availability and request tables exist
// (the real pages use migration 044; this file only feeds /preview/booking).
//
// Money is integer kobo, like everywhere else in the app (code-standards.md).

export const ROLE_TABS = [
  { key: 'doctor', label: 'Doctors', plural: 'doctors' },
  { key: 'nurse', label: 'Nurses', plural: 'nurses' },
  { key: 'pharmacist', label: 'Pharmacy', plural: 'pharmacists' },
  { key: 'medical_lab_scientist', label: 'Lab', plural: 'lab scientists' },
];

export const SAMPLE_AREA = 'Garki, Abuja';
export const SAMPLE_RADIUS_KM = 8;
export const SAMPLE_WHEN = 'Sat night';
export const SAMPLE_SHIFT = { label: 'Sat 12 Dec · 8pm – 8am', hours: 12 };

// count = how many the example says are free in the radius (the list shows the top 3).
export const SAMPLE_PROFESSIONALS = {
  doctor: {
    count: 12,
    people: [
      { id: 'tunde-a', name: 'Tunde A.', role: 'Medical officer', detail: '6 yrs', distanceKm: 3.4, licenceValidTo: 'Jan 2027', rateKobo: 4500000, rating: 4.9, shifts: 9 },
      { id: 'ngozi-e', name: 'Ngozi E.', role: 'Medical officer', detail: '4 yrs', distanceKm: 4.0, licenceValidTo: 'Jun 2027', rateKobo: 4000000, rating: 4.7, shifts: 6 },
      { id: 'ibrahim-s', name: 'Ibrahim S.', role: 'Registrar', detail: '9 yrs', distanceKm: 6.2, licenceValidTo: 'Mar 2027', rateKobo: 6000000, rating: 4.8, shifts: 14 },
    ],
  },
  nurse: {
    count: 9,
    people: [
      { id: 'amaka-o', name: 'Amaka O.', role: 'Registered nurse', detail: 'ICU', distanceKm: 2.1, licenceValidTo: 'Mar 2027', rateKobo: 2000000, rating: 4.8, shifts: 12 },
      { id: 'chidi-e', name: 'Chidi E.', role: 'Registered nurse', detail: 'Theatre', distanceKm: 3.3, licenceValidTo: 'Aug 2027', rateKobo: 2000000, rating: 4.6, shifts: 7 },
      { id: 'zainab-m', name: 'Zainab M.', role: 'Midwife', detail: 'Labour ward', distanceKm: 5.8, licenceValidTo: 'Nov 2027', rateKobo: 1900000, rating: 4.9, shifts: 10 },
    ],
  },
  pharmacist: {
    count: 4,
    people: [
      { id: 'halima-b', name: 'Halima B.', role: 'Pharmacist', detail: 'Community', distanceKm: 2.7, licenceValidTo: 'Feb 2027', rateKobo: 2500000, rating: 4.8, shifts: 8 },
      { id: 'emeka-n', name: 'Emeka N.', role: 'Pharmacist', detail: 'Hospital', distanceKm: 4.5, licenceValidTo: 'Sep 2027', rateKobo: 2800000, rating: 4.7, shifts: 5 },
      { id: 'funke-a', name: 'Funke A.', role: 'Pharmacist', detail: 'Dispensary', distanceKm: 7.1, licenceValidTo: 'Dec 2027', rateKobo: 2400000, rating: 4.5, shifts: 3 },
    ],
  },
  medical_lab_scientist: {
    count: 3,
    people: [
      { id: 'segun-o', name: 'Segun O.', role: 'Lab scientist', detail: 'Haematology', distanceKm: 3.0, licenceValidTo: 'Apr 2027', rateKobo: 2000000, rating: 4.7, shifts: 6 },
      { id: 'blessing-u', name: 'Blessing U.', role: 'Lab scientist', detail: 'Microbiology', distanceKm: 5.2, licenceValidTo: 'Oct 2027', rateKobo: 2200000, rating: 4.8, shifts: 4 },
      { id: 'musa-k', name: 'Musa K.', role: 'Lab scientist', detail: 'Chemistry', distanceKm: 7.6, licenceValidTo: 'Jul 2027', rateKobo: 2100000, rating: 4.4, shifts: 2 },
    ],
  },
};

export function findSampleProfessional(id) {
  for (const group of Object.values(SAMPLE_PROFESSIONALS)) {
    const match = group.people.find((person) => person.id === id);
    if (match) {
      return match;
    }
  }
  return null;
}

// Example incoming requests for the professional's Requests screen.
export const SAMPLE_REQUESTS = [
  { id: 'req-1', facility: 'Example Clinic, Garki', kind: 'Example clinic', distanceKm: 2.1, shift: 'Sat 12 Dec · 8pm – 8am', role: 'Registered nurse · ICU', rateKobo: 2000000, status: 'new' },
  { id: 'req-2', facility: 'Example Hospital, Wuse', kind: 'Example hospital', distanceKm: 4.6, shift: 'Fri 11 Dec · 8am – 8pm', role: 'Registered nurse · ICU', rateKobo: 2000000, status: 'secured' },
];

export const TRAVEL_RADII_KM = [5, 8, 10, 15];

// Request window and pay window, in hours (design: both 2 hours).
export const ACCEPT_WINDOW_HOURS = 2;
export const PAY_WINDOW_HOURS = 2;
