import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Banknote, MapPin, Rocket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import SelectChip from '@/components/ui/SelectChip';
import SectionLabel from '@/components/ui/SectionLabel';
import ConfirmModal from '@/components/ui/ConfirmModal';
import FeeBreakdown from '@/components/payments/FeeBreakdown';
import PageContainer from '@/components/layout/PageContainer';
import HeaderBand from '@/components/layout/HeaderBand';
import { usePostShift } from '@/hooks/usePayments';
import { useAuth } from '@/hooks/useAuth';
import { useOwnFacilityProfile } from '@/hooks/useProfile';
import NearbyInvitePanel from '@/features/booking/NearbyInvitePanel';
import { errorMessage } from '@/features/booking/bookingUtils';
import {
  calculateFacilityFee,
  calculateFacilityTotal,
  calculateNet,
  feePercent,
  formatNaira,
  nairaToKobo,
} from '@/utils/money';
import { FACILITY_FEE_RATE, PROFESSIONAL_FEE_RATE } from '@/constants/fees';

// Quick-fill title presets (the LAI "Standard / Urgent / Weekend / Night" chips).
const TITLE_PRESETS = [
  { key: 'Standard', title: 'Locum Doctor — General Practice' },
  { key: 'Urgent', title: 'Urgent Locum Cover' },
  { key: 'Weekend', title: 'Weekend Locum Doctor' },
  { key: 'Night', title: 'Night Shift Locum' },
];

const DESC_TEMPLATES = [
  { key: 'Full service', text: 'Full GP services including consultations, basic procedures, and prescriptions. Moderate patient load.' },
  { key: 'Basic clinic', text: 'Standard outpatient consultations and prescriptions. Chill clinic with a moderate patient load.' },
  { key: 'With procedures', text: 'GP duties plus minor procedures: wound suturing & dressing, I&D, injections, nebuliser.' },
];

// Local date helpers for the quick-select chips and combining date+time → ISO.
function isoDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
function combine(date, time) {
  return date && time ? new Date(`${date}T${time}`) : null;
}
const DATE_PRESETS = [
  { key: 'Tomorrow', offset: 1 },
  { key: 'In 2 days', offset: 2 },
  { key: 'In 3 days', offset: 3 },
];
const TIME_PRESETS = [
  { key: 'Morning', start: '08:00', end: '14:00' },
  { key: 'Afternoon', start: '14:00', end: '20:00' },
  { key: 'Full day', start: '08:00', end: '18:00' },
];

function PostShift() {
  const navigate = useNavigate();
  const { postShift, loading: posting } = usePostShift();
  const { userId } = useAuth();
  // The job's location is the facility's own location (set at onboarding) — it is
  // not chosen per job.
  const { profile: facilityProfile } = useOwnFacilityProfile(userId);
  const facilityCity = facilityProfile?.city ?? null;
  // "Kuje, FCT" under the street address (the state is left off when it repeats the city).
  const facilityPlace = [facilityCity, facilityProfile?.state]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(', ');
  const [form, setForm] = useState({
    roleRequired: '',
    requirements: '',
    date: '',
    start: '',
    end: '',
    hourlyRate: '',
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  // "Invite these": which specialty to notify, or null to skip (see NearbyInvitePanel).
  const [inviteSpecialty, setInviteSpecialty] = useState(null);

  function update(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }
  function handleChange(event) {
    update(event.target.name, event.target.value);
  }

  // Working hours + estimated total, derived from the chosen window and rate.
  const { hours, totalKobo } = useMemo(() => {
    const startDt = combine(form.date, form.start);
    const endDt = combine(form.date, form.end);
    if (!startDt || !endDt || endDt <= startDt) {
      return { hours: 0, totalKobo: 0 };
    }
    const h = Math.round(((endDt - startDt) / 3_600_000) * 10) / 10;
    const rate = Number(form.hourlyRate);
    return { hours: h, totalKobo: rate > 0 ? nairaToKobo(rate * h) : 0 };
  }, [form.date, form.start, form.end, form.hourlyRate]);

  // Two-sided fee: the facility pays the shift pay + 10%; the professional gets the
  // shift pay − 10% at payout. Nothing is charged at posting: the facility pays
  // this total when it accepts someone (verify-payment checks it then).
  const facilityFeeKobo = calculateFacilityFee(totalKobo);
  const chargeKobo = calculateFacilityTotal(totalKobo);
  const professionalNetKobo = calculateNet(totalKobo);
  const facilityFeeLabel = `Locumii fee (${feePercent(FACILITY_FEE_RATE)}%)`;
  const breakdownRows = [
    { label: `Shift pay (${hours}h)`, value: formatNaira(totalKobo) },
    { label: facilityFeeLabel, value: formatNaira(facilityFeeKobo) },
  ];

  function validate() {
    const next = {};
    if (form.roleRequired.trim().length === 0) next.roleRequired = 'Add a job title.';
    if (!form.date) next.date = 'Choose a date.';
    const startDt = combine(form.date, form.start);
    if (!form.start) next.start = 'Set a start time.';
    else if (startDt && startDt < new Date()) next.start = 'Start must be in the future.';
    if (!form.end) next.end = 'Set an end time.';
    else if (form.start && hours <= 0) next.end = 'End must be after the start.';
    if (!(Number(form.hourlyRate) > 0)) next.hourlyRate = 'Enter an hourly rate.';
    if (!facilityCity) {
      next.city = 'Your facility profile has no location yet — add it on My Profile first.';
    }
    return next;
  }

  function handlePublish() {
    setSubmitError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    setShowSummary(true);
  }

  async function handleConfirmPost() {
    setShowSummary(false);
    setSubmitError(null);
    const { shiftId, error } = await postShift({
      shift: {
        roleRequired: form.roleRequired.trim(),
        startTime: combine(form.date, form.start).toISOString(),
        endTime: combine(form.date, form.end).toISOString(),
        payRateKobo: totalKobo,
        requirements: form.requirements.trim(),
      },
      inviteSpecialty,
    });
    if (error || !shiftId) {
      // Before the database update is applied, this says so in plain words.
      setSubmitError(errorMessage(error, 'Could not post the job. Please try again.'));
      return;
    }
    navigate('/facility/dashboard');
  }

  return (
    <div className="min-h-screen pb-28">
      <PageContainer>
        <HeaderBand
          aside="Post a shift"
          title="Create a new job"
          subtitle="Posting is free. You pay only when you accept someone."
          actions={
            <Button
              size="sm"
              variant="outline"
              className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
              onClick={() => navigate('/facility/nearby')}
            >
              <MapPin className="size-4" aria-hidden="true" />
              Need someone today?
            </Button>
          }
        />

        {/* Job details */}
        <div className="flex flex-col gap-2">
          <SectionLabel>Job details</SectionLabel>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {TITLE_PRESETS.map((preset) => (
                  <SelectChip
                    key={preset.key}
                    selected={form.roleRequired === preset.title}
                    onClick={() => update('roleRequired', preset.title)}
                  >
                    {preset.key}
                  </SelectChip>
                ))}
              </div>
              <Field label="Job title" error={errors.roleRequired}>
                <Input
                  name="roleRequired"
                  value={form.roleRequired}
                  onChange={handleChange}
                  placeholder="e.g. Locum Doctor Needed"
                  aria-invalid={Boolean(errors.roleRequired)}
                />
              </Field>
              <Field label="Description & requirements">
                <div className="mb-2 flex flex-wrap gap-2">
                  {DESC_TEMPLATES.map((template) => (
                    <SelectChip
                      key={template.key}
                      selected={form.requirements === template.text}
                      onClick={() => update('requirements', template.text)}
                    >
                      {template.key}
                    </SelectChip>
                  ))}
                </div>
                <Textarea
                  name="requirements"
                  value={form.requirements}
                  onChange={handleChange}
                  placeholder="Describe job duties, procedures, and any requirements…"
                  rows={4}
                />
              </Field>
            </CardContent>
          </Card>
        </div>

        {/* Date & time */}
        <div className="flex flex-col gap-2">
          <SectionLabel>Date &amp; time</SectionLabel>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {DATE_PRESETS.map((preset) => (
                  <SelectChip
                    key={preset.key}
                    selected={form.date === isoDate(preset.offset)}
                    onClick={() => update('date', isoDate(preset.offset))}
                  >
                    {preset.key}
                  </SelectChip>
                ))}
              </div>
              <Field label="Job date" error={errors.date}>
                <Input
                  type="date"
                  name="date"
                  value={form.date}
                  onChange={handleChange}
                  aria-invalid={Boolean(errors.date)}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                {TIME_PRESETS.map((preset) => (
                  <SelectChip
                    key={preset.key}
                    selected={form.start === preset.start && form.end === preset.end}
                    onClick={() => setForm((prev) => ({ ...prev, start: preset.start, end: preset.end }))}
                  >
                    {preset.key}
                  </SelectChip>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start" error={errors.start}>
                  <Input type="time" name="start" value={form.start} onChange={handleChange} aria-invalid={Boolean(errors.start)} />
                </Field>
                <Field label="End" error={errors.end}>
                  <Input type="time" name="end" value={form.end} onChange={handleChange} aria-invalid={Boolean(errors.end)} />
                </Field>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Who nearby is free for this time (availability-first booking) */}
        <NearbyInvitePanel
          start={combine(form.date, form.start)}
          end={combine(form.date, form.end)}
          onInviteChange={setInviteSpecialty}
        />

        {/* Compensation */}
        <div className="flex flex-col gap-2">
          <SectionLabel>Compensation</SectionLabel>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <Field label="Hourly rate (₦)" error={errors.hourlyRate}>
                <div className="relative">
                  <Banknote className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    type="number"
                    inputMode="numeric"
                    name="hourlyRate"
                    min="0"
                    step="500"
                    value={form.hourlyRate}
                    onChange={handleChange}
                    placeholder="e.g. 15000"
                    className="pl-9"
                    aria-invalid={Boolean(errors.hourlyRate)}
                  />
                </div>
              </Field>
              {totalKobo > 0 ? (
                <FeeBreakdown
                  rows={breakdownRows}
                  total={{ label: 'You pay when you accept someone', value: formatNaira(chargeKobo) }}
                  note={`Nothing is charged now. The professional receives ${formatNaira(professionalNetKobo)} after their own ${feePercent(PROFESSIONAL_FEE_RATE)}% Locumii fee.`}
                />
              ) : (
                <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                  Pick a date, time and hourly rate to see what you'll pay.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Location — every job is at the facility's own (verified) address, so it
            is not chosen per job. Show the full address and where to change it. */}
        <div className="flex flex-col gap-2">
          <SectionLabel>Location</SectionLabel>
          <Card>
            <CardContent className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">
                  {facilityProfile?.address || facilityCity || 'No location on your profile yet'}
                </p>
                {facilityPlace && facilityProfile?.address && (
                  <p className="text-xs text-muted-foreground">{facilityPlace}</p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  Jobs are posted at your facility's address.
                </p>
              </div>
              <Link
                to="/facility/profile"
                className="shrink-0 text-sm font-medium text-primary-ink underline-offset-2 hover:underline"
              >
                Change
              </Link>
            </CardContent>
          </Card>
          {errors.city && <p className="text-sm text-destructive">{errors.city}</p>}
        </div>

        {submitError && <p className="text-sm text-destructive">{submitError}</p>}
      </PageContainer>

      {/* Sticky publish bar. On mobile it sits flush above the h-16 bottom tab bar
          (which is fixed at bottom-0 with a higher z-index and was covering the
          button); at md+ the tab bar is hidden so the publish bar drops to the edge. */}
      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-border bg-background px-4 py-3 md:bottom-0">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <div className="hidden flex-1 sm:block">
            <p className="text-xs text-muted-foreground">
              Free to post. You pay this when you accept someone, incl. {feePercent(FACILITY_FEE_RATE)}% Locumii fee
            </p>
            <p className="font-mono text-base font-bold text-foreground tabular-nums">
              {formatNaira(chargeKobo)}
            </p>
          </div>
          <Button type="button" size="lg" className="w-full sm:w-auto" onClick={handlePublish} disabled={posting}>
            <Rocket className="size-4" aria-hidden="true" />
            {posting ? 'Posting…' : 'Publish job'}
            {!posting && <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      <ConfirmModal
        isOpen={showSummary}
        title="Post this job?"
        message={
          totalKobo > 0
            ? `Nothing is charged now. When you accept an applicant, you pay ${formatNaira(chargeKobo)} through Paystack, and Locumii holds it until both sides confirm the job is done.`
            : ''
        }
        confirmLabel="Post job"
        busy={posting}
        onConfirm={handleConfirmPost}
        onCancel={() => setShowSummary(false)}
      >
        {totalKobo > 0 && (
          <FeeBreakdown
            tone="plain"
            rows={breakdownRows}
            total={{ label: 'You pay when you accept someone', value: formatNaira(chargeKobo) }}
            note={`The professional receives ${formatNaira(professionalNetKobo)}.`}
          />
        )}
      </ConfirmModal>
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default PostShift;
