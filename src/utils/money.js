// Money is stored and transmitted as integer kobo (1 Naira = 100 kobo) to avoid
// floating-point errors. These helpers convert to/from the Naira shown in the UI.
// Pure functions only — no side effects (imports the shared fee rates).
import { FACILITY_FEE_RATE, PROFESSIONAL_FEE_RATE } from '@/constants/fees';

const KOBO_PER_NAIRA = 100;

// Naira (number from a form field) -> integer kobo for the database.
export function nairaToKobo(naira) {
  return Math.round(Number(naira) * KOBO_PER_NAIRA);
}

// Integer kobo (from the database) -> Naira number.
export function koboToNaira(kobo) {
  return Number(kobo) / KOBO_PER_NAIRA;
}

// Integer kobo -> display string, e.g. "₦50,000".
export function formatNaira(kobo) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(koboToNaira(kobo));
}

// Integer kobo -> short display for tight stat tiles, e.g. "₦450", "₦90k",
// "₦1.25M". Guarantees money fits a 3-4 column stats row on a narrow phone;
// full precision stays everywhere else (formatNaira).
export function formatNairaCompact(kobo) {
  const naira = koboToNaira(kobo);
  const abs = Math.abs(naira);
  const trim = (text) => text.replace(/\.0+$|(\.\d*?)0+$/, '$1');
  if (abs >= 1_000_000) {
    return `₦${trim((naira / 1_000_000).toFixed(2))}M`;
  }
  if (abs >= 1_000) {
    return `₦${trim((naira / 1_000).toFixed(1))}k`;
  }
  return `₦${Math.round(naira)}`;
}

// Fee taken from the professional, in kobo: round(shift * PROFESSIONAL_FEE_RATE).
// Mirrors the server-side release-payment calculation.
export function calculateCommission(shiftKobo) {
  return Math.round(Number(shiftKobo) * PROFESSIONAL_FEE_RATE);
}

// Amount the professional receives after their 10% fee, in kobo
// (net_amount_naira = shift − professional fee).
export function calculateNet(shiftKobo) {
  return Number(shiftKobo) - calculateCommission(shiftKobo);
}

// Fee added on top for the facility, in kobo: round(shift * FACILITY_FEE_RATE).
// Mirrors the server-side verify-payment check.
export function calculateFacilityFee(shiftKobo) {
  return Math.round(Number(shiftKobo) * FACILITY_FEE_RATE);
}

// What the facility is charged at posting, in kobo: shift + facility fee.
export function calculateFacilityTotal(shiftKobo) {
  return Number(shiftKobo) + calculateFacilityFee(shiftKobo);
}

// Everything Locumii keeps on a shift before payment-provider costs, in kobo.
export function calculatePlatformTake(shiftKobo) {
  return calculateFacilityFee(shiftKobo) + calculateCommission(shiftKobo);
}

// Fee rate as a whole-number percent for copy, e.g. 0.1 -> 10.
export function feePercent(rate) {
  return Math.round(Number(rate) * 100);
}
