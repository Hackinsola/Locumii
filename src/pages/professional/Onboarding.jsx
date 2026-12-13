import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Check,
  FlaskConical,
  Phone,
  Pill,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import SectionLabel from '@/components/ui/SectionLabel';
import Logo from '@/components/layout/Logo';
import Reveal from '@/components/layout/Reveal';
import PageContainer from '@/components/layout/PageContainer';
import { PROFESSIONAL_SPECIALTIES } from '@/constants/options';
import StatesPicker from '@/components/location/StatesPicker';
import {
  COUNCIL_REG_HINTS,
  validateCouncilRegNumber,
  validateNigerianPhone,
} from '@/utils/validators';
import { useSaveProfessionalProfile } from '@/hooks/useProfile';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

const SPECIALTY_VALUES = PROFESSIONAL_SPECIALTIES.map((item) => item.value);
const SPECIALTY_ICONS = {
  doctor: Stethoscope,
  nurse: Activity,
  pharmacist: Pill,
  medical_lab_scientist: FlaskConical,
};

// Step 2 of 3: the few facts a hospital and our reviewers need. Name and phone
// come from sign-up when we have them, so most people never retype them. Photo and
// bio are optional and live on the Me tab.
function Onboarding() {
  const navigate = useNavigate();
  const { saveProfile, loading } = useSaveProfessionalProfile();
  const signupData = useAuthStore((state) => state.session?.user?.user_metadata) ?? {};
  const signupPhone = (signupData.phone ?? '').replace(/\s+/g, '');
  const hasSignupPhone = validateNigerianPhone(signupPhone);
  const [form, setForm] = useState({
    fullName: signupData.full_name ?? '',
    specialty: '',
    councilRegNumber: '',
    phone: hasSignupPhone ? signupPhone : '',
    yearsExperience: '',
    preferredCities: [],
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);

  function update(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleChange(event) {
    update(event.target.name, event.target.value);
  }

  function validate() {
    const next = {};
    if (form.fullName.trim().length === 0) {
      next.fullName = 'Enter your full name.';
    }
    if (!SPECIALTY_VALUES.includes(form.specialty)) {
      next.specialty = 'Select your profession.';
    }
    if (form.councilRegNumber.trim().length === 0) {
      next.councilRegNumber = 'Enter your council registration number.';
    } else if (
      SPECIALTY_VALUES.includes(form.specialty) &&
      !validateCouncilRegNumber(form.specialty, form.councilRegNumber)
    ) {
      next.councilRegNumber = `Enter a valid registration number (format: ${COUNCIL_REG_HINTS[form.specialty]}).`;
    }
    if (!validateNigerianPhone(form.phone.replace(/\s+/g, ''))) {
      next.phone = 'Enter a valid Nigerian phone number.';
    }
    const years = Number(form.yearsExperience);
    if (!Number.isInteger(years) || years < 0) {
      next.yearsExperience = 'Enter your years of experience as a whole number.';
    }
    if (form.preferredCities.length === 0) {
      next.preferredCities = 'Choose at least one state you work in.';
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    const { error } = await saveProfile({
      fullName: form.fullName.trim(),
      specialty: form.specialty,
      councilRegNumber: form.councilRegNumber.trim(),
      phone: form.phone.replace(/\s+/g, '').trim(),
      yearsExperience: Number(form.yearsExperience),
      bio: '',
      preferredCities: form.preferredCities,
    });
    if (error) {
      setSubmitError(error.message ?? 'Could not save your profile. Please try again.');
      return;
    }
    navigate('/professional/documents', { state: { fromOnboarding: true } });
  }

  const regHint = form.specialty ? COUNCIL_REG_HINTS[form.specialty] : 'e.g. MDC/2024/12345';

  return (
    <div className="min-h-screen pb-28">
      {/* Branded header with a soft green glow */}
      <div className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 size-72 -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(closest-side, color-mix(in oklab, var(--primary) 20%, transparent), transparent)',
          }}
        />
        <div className="relative flex flex-col items-center gap-3 px-4 pt-10 pb-2 text-center">
          <Logo />
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary-ink uppercase">Step 2 of 3</p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">About you</h1>
            <p className="text-sm text-muted-foreground">Four quick answers. Your documents come next.</p>
          </div>
        </div>
      </div>

      <PageContainer>
        <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
          {/* Profession */}
          <Reveal className="flex flex-col gap-2">
            <SectionLabel>I am a…</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              {PROFESSIONAL_SPECIALTIES.map((item) => {
                const Icon = SPECIALTY_ICONS[item.value] ?? Stethoscope;
                const selected = form.specialty === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => update('specialty', item.value)}
                    className={cn(
                      'relative flex flex-col items-center gap-2 rounded-2xl border p-4 text-center transition-all duration-150 active:scale-[0.98]',
                      selected
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-card hover:border-foreground/30'
                    )}
                  >
                    {selected && (
                      <span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                    )}
                    <span
                      className={cn(
                        'flex size-11 items-center justify-center rounded-xl',
                        selected ? 'bg-primary/15 text-primary-ink' : 'bg-muted text-muted-foreground'
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span
                      className={cn(
                        'text-sm font-medium',
                        selected ? 'text-primary-ink' : 'text-foreground'
                      )}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.specialty && <p className="text-sm text-destructive">{errors.specialty}</p>}
          </Reveal>

          {/* Personal details */}
          <Reveal className="flex flex-col gap-4" delay={60}>
            <SectionLabel>Your details</SectionLabel>
            <Field label="Full name" error={errors.fullName}>
              <Input
                name="fullName"
                value={form.fullName}
                onChange={handleChange}
                placeholder="Dr. Jane Doe"
                aria-invalid={Boolean(errors.fullName)}
              />
            </Field>
            {!hasSignupPhone && (
            <Field label="Phone number" error={errors.phone}>
              <div className="relative">
                <Phone className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="0801 234 5678"
                  className="pl-9"
                  aria-invalid={Boolean(errors.phone)}
                />
              </div>
            </Field>
            )}
            <Field label="Years of experience" error={errors.yearsExperience}>
              <Input
                name="yearsExperience"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={form.yearsExperience}
                onChange={handleChange}
                placeholder="e.g. 5"
                aria-invalid={Boolean(errors.yearsExperience)}
              />
            </Field>
          </Reveal>

          {/* Verification */}
          <Reveal delay={120}>
            <Card className="border-primary/30">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-primary-ink">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">License verification</p>
                    <p className="text-xs text-muted-foreground">
                      Confirm your council registration to get verified.
                    </p>
                  </div>
                </div>
                <Field label="Council registration number" error={errors.councilRegNumber}>
                  <Input
                    name="councilRegNumber"
                    value={form.councilRegNumber}
                    onChange={handleChange}
                    placeholder={regHint}
                    aria-invalid={Boolean(errors.councilRegNumber)}
                  />
                </Field>
              </CardContent>
            </Card>
          </Reveal>

          {/* States */}
          <Reveal className="flex flex-col gap-2" delay={180}>
            <SectionLabel>Where you work</SectionLabel>
            <p className="text-sm text-muted-foreground">
              Pick every state you can take shifts in. You can change this any time.
            </p>
            <StatesPicker
              value={form.preferredCities}
              onChange={(next) => update('preferredCities', next)}
              invalid={Boolean(errors.preferredCities)}
            />
            {errors.preferredCities && (
              <p className="text-sm text-destructive">{errors.preferredCities}</p>
            )}
          </Reveal>

          {submitError && <p className="text-sm text-destructive">{submitError}</p>}
        </form>
      </PageContainer>

      {/* Sticky bottom CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <p className="hidden flex-1 text-sm text-muted-foreground sm:block">
            Next: upload your licence and ID.
          </p>
          <Button
            type="button"
            size="lg"
            className="w-full sm:w-auto"
            onClick={handleSubmit}
            disabled={loading}
          >
            {loading ? 'Saving…' : 'Continue'}
            {!loading && <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Labelled field wrapper with an inline error message.
function Field({ label, error, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default Onboarding;
