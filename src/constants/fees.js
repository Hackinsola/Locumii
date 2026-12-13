// Platform fee constants. Kept out of component/hook files per code-standards
// ("no hardcoded commission rates in components/hooks"). The authoritative
// calculations run server-side in the verify-payment and release-payment Edge
// Functions; these constants keep the client-side previews in sync.
//
// Two-sided fee (decision 2026-12-12): Locumii takes 10% from each side of a
// shift. On a ₦20,000 shift the facility pays ₦22,000 (shift + 10%) and the
// professional receives ₦18,000 (shift − 10%).

// Added on top of the shift rate and charged to the facility at posting.
export const FACILITY_FEE_RATE = 0.1;

// Deducted from the shift rate at payout to the professional.
export const PROFESSIONAL_FEE_RATE = 0.1;

// Kept for older imports: the professional-side commission.
export const COMMISSION_RATE = PROFESSIONAL_FEE_RATE;
