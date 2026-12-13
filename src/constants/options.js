// Shared option lists for forms. Values must match the database enum/columns;
// labels are what the user sees.

// professional_profiles.specialty enum -> display label.
export const PROFESSIONAL_SPECIALTIES = [
  { value: 'doctor', label: 'Medical Doctor' },
  { value: 'nurse', label: 'Nurse' },
  { value: 'pharmacist', label: 'Pharmacist' },
  { value: 'medical_lab_scientist', label: 'Medical Laboratory Scientist' },
];

// Nigeria's 36 states and the FCT, in alphabetical order (FCT listed as "FCT").
// facility_profiles.state and professional_profiles.preferred_cities hold these names.
export const NIGERIA_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT', 'Gombe', 'Imo',
  'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara',
];

// The six FCT area councils. Locumii launched in the FCT only, so older profiles and
// shifts store these council names. They stay valid and are read as "FCT".
export const FCT_CITIES = [
  'Abuja Municipal (AMAC)',
  'Bwari',
  'Gwagwalada',
  'Kuje',
  'Kwali',
  'Abaji',
];

// Maps a stored location (a state name, or an old FCT council name) to its state.
// Returns null for anything unknown.
export function stateForArea(value) {
  if (!value) {
    return null;
  }
  if (NIGERIA_STATES.includes(value)) {
    return value;
  }
  if (FCT_CITIES.includes(value) || /abuja|fct/i.test(value)) {
    return 'FCT';
  }
  return null;
}

// Turns a stored preferred_cities list (which may mix states and old FCT council
// names) into a clean list of state names, without duplicates.
export function normalizeStates(values) {
  const out = [];
  for (const value of values ?? []) {
    const state = stateForArea(value);
    if (state && !out.includes(state)) {
      out.push(state);
    }
  }
  return out;
}

// Display label for a state name ("FCT" reads as "Abuja (FCT)").
export function stateLabel(state) {
  return state === 'FCT' ? 'Abuja (FCT)' : state;
}

// facility_profiles.facility_type enum -> display label.
export const FACILITY_TYPES = [
  { value: 'clinic', label: 'Clinic' },
  { value: 'hospital', label: 'Hospital' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'diagnostic_lab', label: 'Diagnostic Laboratory' },
];

// credentials.doc_type enum -> display label. The licence and ID are required; the
// NYSC certificate is optional (not everyone has one yet).
export const CREDENTIAL_DOC_TYPES = [
  { value: 'mdcn_license', label: 'MDCN / Council License' },
  { value: 'nysc_cert', label: 'NYSC Certificate', optional: true },
  { value: 'government_id', label: 'Government-issued ID' },
];

// Mirrors the credentials Storage bucket's allowed_mime_types and file_size_limit.
export const ACCEPTED_DOC_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
export const MAX_DOC_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
