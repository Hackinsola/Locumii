import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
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
import { Textarea } from '@/components/ui/textarea';
import SectionLabel from '@/components/ui/SectionLabel';
import Reveal from '@/components/layout/Reveal';
import PageContainer from '@/components/layout/PageContainer';
import { FACILITY_TYPES } from '@/constants/options';
import StateSelect from '@/components/location/StateSelect';
import { validateCACNumber, validateNigerianPhone } from '@/utils/validators';
import { useSaveFacilityProfile } from '@/hooks/useProfile';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

const FACILITY_TYPE_VALUES = FACILITY_TYPES.map((item) => item.value);
const FACILITY_TYPE_ICONS = {
  clinic: Stethoscope,
  hospital: Building2,
  pharmacy: Pill,
  diagnostic_lab: FlaskConical,
};

function Onboarding() {
  const navigate = useNavigate();
  const { saveProfile, loading } = useSaveFacilityProfile();
  // Name and phone given at sign-up pre-fill the form, so nobody types them twice.
  const signupData = useAuthStore((state) => state.session?.user?.user_metadata) ?? {};
  const [form, setForm] = useState({
    facilityName: '',
    facilityType: '',
    cacNumber: '',
    address: '',
    state: '',
    city: '',
    contactName: signupData.full_name ?? '',
    contactPhone: signupData.phone ?? '',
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
    if (form.facilityName.trim().length === 0) {
      next.facilityName = 'Enter the clinic name.';
    }
    if (!FACILITY_TYPE_VALUES.includes(form.facilityType)) {
      next.facilityType = 'Select the clinic type.';
    }
    // CAC is optional at sign-up. It is needed before the clinic is verified,
    // which happens before its first booking, and can be added from Account.
    if (form.cacNumber.trim().length > 0 && !validateCACNumber(form.cacNumber)) {
      next.cacNumber = 'Enter a valid CAC number, e.g. RC123456 or BN1234567.';
    }
    if (form.address.trim().length === 0) {
      next.address = 'Enter the clinic address.';
    }
    if (!form.state) {
      next.state = 'Choose the state.';
    }
    if (form.city.trim().length === 0) {
      next.city = 'Enter the town or area, e.g. Ikeja.';
    }
    if (form.contactName.trim().length === 0) {
      next.contactName = 'Enter your name.';
    }
    if (!validateNigerianPhone(form.contactPhone)) {
      next.contactPhone = 'Enter a valid Nigerian phone number.';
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
      facilityName: form.facilityName.trim(),
      facilityType: form.facilityType,
      cacNumber: form.cacNumber.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state,
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone.trim(),
    });
    if (error) {
      setSubmitError(error.message ?? 'Could not save your clinic. Please try again.');
      return;
    }
    navigate('/');
  }

  return (
    <div className="min-h-screen pb-28">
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
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary-ink">
            <Building2 className="size-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Set up your clinic</h1>
            <p className="text-sm text-muted-foreground">
              One screen, and you can start finding staff.
            </p>
          </div>
        </div>
      </div>

      <PageContainer>
        <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
          {/* Clinic type */}
          <Reveal className="flex flex-col gap-2">
            <SectionLabel>Clinic type</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              {FACILITY_TYPES.map((item) => {
                const Icon = FACILITY_TYPE_ICONS[item.value] ?? Building2;
                const selected = form.facilityType === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => update('facilityType', item.value)}
                    className={cn(
                      'relative flex flex-col items-center gap-2 rounded-2xl border p-4 text-center transition-all duration-150 active:scale-[0.98]',
                      selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-foreground/30'
                    )}
                  >
                    {selected && (
                      <span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                    )}
                    <span className={cn('flex size-11 items-center justify-center rounded-xl', selected ? 'bg-primary/15 text-primary-ink' : 'bg-muted text-muted-foreground')}>
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className={cn('text-sm font-medium', selected ? 'text-primary-ink' : 'text-foreground')}>
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.facilityType && <p className="text-sm text-destructive">{errors.facilityType}</p>}
          </Reveal>

          {/* Clinic details */}
          <Reveal className="flex flex-col gap-4" delay={60}>
            <SectionLabel>Clinic details</SectionLabel>
            <Field label="Clinic name" error={errors.facilityName}>
              <Input
                name="facilityName"
                value={form.facilityName}
                onChange={handleChange}
                placeholder="e.g. Sunrise Medical Centre"
                aria-invalid={Boolean(errors.facilityName)}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="State" error={errors.state}>
                <StateSelect
                  value={form.state}
                  onChange={(value) => update('state', value)}
                  aria-invalid={Boolean(errors.state)}
                />
              </Field>
              <Field label="Town or area" error={errors.city}>
                <Input
                  name="city"
                  value={form.city}
                  onChange={handleChange}
                  placeholder="e.g. Ikeja, Wuse 2, GRA"
                  aria-invalid={Boolean(errors.city)}
                />
              </Field>
            </div>
            <Field label="Street address" error={errors.address}>
              <Textarea
                name="address"
                value={form.address}
                onChange={handleChange}
                placeholder="So staff can find you"
                rows={2}
                aria-invalid={Boolean(errors.address)}
              />
            </Field>
          </Reveal>

          {/* Contact */}
          <Reveal className="flex flex-col gap-4" delay={120}>
            <SectionLabel>Who to contact</SectionLabel>
            <Field label="Your name" error={errors.contactName}>
              <Input
                name="contactName"
                value={form.contactName}
                onChange={handleChange}
                placeholder="Full name"
                aria-invalid={Boolean(errors.contactName)}
              />
            </Field>
            <Field label="Clinic phone number" error={errors.contactPhone}>
              <div className="relative">
                <Phone className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  name="contactPhone"
                  value={form.contactPhone}
                  onChange={handleChange}
                  placeholder="08012345678"
                  className="pl-9"
                  aria-invalid={Boolean(errors.contactPhone)}
                />
              </div>
            </Field>
          </Reveal>

          {/* CAC, optional now */}
          <Reveal delay={180}>
            <Card className="border-primary/30">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-primary-ink">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">CAC number (optional now)</p>
                    <p className="text-xs text-muted-foreground">
                      We need it to verify your clinic before your first booking. You can add it later in Account.
                    </p>
                  </div>
                </div>
                <Field label="CAC registration number" error={errors.cacNumber}>
                  <Input
                    name="cacNumber"
                    value={form.cacNumber}
                    onChange={handleChange}
                    placeholder="RC123456 or BN1234567"
                    aria-invalid={Boolean(errors.cacNumber)}
                  />
                </Field>
              </CardContent>
            </Card>
          </Reveal>

          {submitError && <p className="text-sm text-destructive">{submitError}</p>}
        </form>
      </PageContainer>

      {/* Sticky CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <p className="hidden flex-1 text-sm text-muted-foreground sm:block">
            You can add a description and your CAC number later.
          </p>
          <Button
            type="button"
            size="lg"
            className="w-full sm:w-auto"
            onClick={handleSubmit}
            disabled={loading}
          >
            {loading ? 'Saving…' : 'Complete setup'}
            {!loading && <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>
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

export default Onboarding;
