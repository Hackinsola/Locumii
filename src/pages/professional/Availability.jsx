import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import PageContainer from '@/components/layout/PageContainer';
import SelectChip from '@/components/ui/SelectChip';
import { Input } from '@/components/ui/input';
import { DarkHeader, LocationCard, SetupNotice, SwitchRow } from '@/features/booking/parts';
import { isNotSetUp, normalizeSlots, tonightUntil, TRAVEL_RADII_KM, WEEK } from '@/features/booking/bookingUtils';
import { useBookingAvailability, useMyLocation } from '@/hooks/useBooking';
import { normalizeSchedule } from '@/utils/availability';
import { FCT_CITIES } from '@/constants/options';
import { PROFESSIONAL_FEE_RATE } from '@/constants/fees';
import { calculateNet, feePercent, formatNaira, koboToNaira, nairaToKobo } from '@/utils/money';
import { cn } from '@/lib/utils';

function SlotButton({ on, label, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'h-[42px] flex-1 rounded-[10px] text-[13px] transition-colors',
        on ? 'bg-primary font-bold text-primary-foreground' : 'border border-input bg-card font-medium text-muted-foreground'
      )}
    >
      {on ? `${label} · free` : label}
    </button>
  );
}

// Professional availability for direct booking: tonight, the week's day and night
// slots, travel radius, minimum rate and location. Verified facilities nearby see
// the result on their Nearby tab (never the location itself, only a distance).
function Availability() {
  const { profile, loading, saving, error: loadError, save } = useBookingAvailability();
  const { location, saving: locating, error: locationError, saveFromDevice } = useMyLocation();

  const [taking, setTaking] = useState(true);
  const [tonight, setTonight] = useState(false);
  const [slots, setSlots] = useState(() => normalizeSlots({}));
  const [radius, setRadius] = useState(8);
  const [minRate, setMinRate] = useState('');
  const [areas, setAreas] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // Seed the form once from the saved profile (one-way sync from the fetch).
  useEffect(() => {
    if (!profile) {
      return;
    }
    /* eslint-disable react-hooks/set-state-in-effect */
    setTaking(profile.available_for_locum ?? true);
    setTonight(Boolean(profile.available_tonight_until) && new Date(profile.available_tonight_until) > new Date());
    setSlots(normalizeSlots(profile.shift_slots));
    setRadius(profile.travel_radius_km ?? 8);
    setMinRate(profile.min_rate_naira ? String(koboToNaira(profile.min_rate_naira)) : '');
    setAreas(profile.preferred_cities ?? []);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [profile]);

  function change(fn) {
    fn();
    setDirty(true);
    setMessage(null);
  }

  function flip(day, slot) {
    change(() => setSlots((prev) => ({ ...prev, [day]: { ...prev[day], [slot]: !prev[day][slot] } })));
  }

  async function handleSave() {
    setError(null);
    const minRateKobo = minRate === '' ? null : nairaToKobo(minRate);
    if (minRateKobo !== null && (!Number.isFinite(minRateKobo) || minRateKobo <= 0)) {
      setError('Enter a minimum rate above ₦0, or leave it empty.');
      return;
    }
    // Keep the older weekly schedule (used by the profile calendar) in step: a day
    // is "on" when either of its slots is free.
    const schedule = normalizeSchedule(profile?.availability);
    for (const [day] of WEEK) {
      schedule[day] = { ...schedule[day], on: slots[day].day || slots[day].night };
    }
    const { error: saveError } = await save({
      available_for_locum: taking,
      available_tonight_until: tonight ? tonightUntil().toISOString() : null,
      shift_slots: slots,
      travel_radius_km: radius,
      min_rate_naira: minRateKobo,
      preferred_cities: areas,
      availability: schedule,
    });
    if (saveError) {
      setError(saveError.message ?? 'Could not save your availability. Please try again.');
      return;
    }
    setDirty(false);
    setMessage('Saved. Hospitals nearby now see this.');
  }

  const freeCount = WEEK.reduce((sum, [day]) => sum + (slots[day].day ? 1 : 0) + (slots[day].night ? 1 : 0), 0);
  const minRateKobo = minRate === '' ? null : nairaToKobo(minRate);

  if (isNotSetUp(loadError) || isNotSetUp(locationError)) {
    return (
      <PageContainer className="max-w-xl" gap="gap-3">
        <DarkHeader title="My availability" subtitle="Only verified facilities near you can see this." />
        <SetupNotice />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="max-w-xl" gap="gap-3">
      <DarkHeader title="My availability" subtitle="Only verified facilities near you can see this." />

      {profile && !profile.is_verified && (
        <p className="rounded-xl border border-brand-accent/30 bg-brand-accent-light px-3 py-2.5 text-[13px] leading-snug text-foreground">
          Hospitals see you once your credentials are verified. You can set this up now.
        </p>
      )}

      {loadError && <p className="text-sm text-destructive">Could not load your availability. Please refresh.</p>}

      {!location ? (
        <LocationCard
          compact
          title="Add your location"
          body="So nearby hospitals can find you. They only see how far away you are, never where you live."
          saving={locating}
          error={locationError?.message}
          onUse={saveFromDevice}
        />
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-3">
          <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <MapPin className="size-4 text-primary-ink" aria-hidden="true" />
            Location set. Hospitals see distance only.
          </span>
          <button
            type="button"
            onClick={saveFromDevice}
            disabled={locating}
            className="h-11 shrink-0 text-[13px] font-semibold text-primary-ink disabled:opacity-60"
          >
            {locating ? 'Updating…' : 'Update'}
          </button>
        </div>
      )}

      <SwitchRow
        title="Taking requests"
        hint="Turn off to hide yourself from hospitals"
        checked={taking}
        onChange={(value) => change(() => setTaking(value))}
      />

      <SwitchRow
        title="Available tonight"
        hint="Shown at the top for urgent requests, until 8am"
        checked={tonight}
        onChange={(value) => change(() => setTonight(value))}
      />

      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-foreground">Every week</span>
          <span className="text-xs text-muted-foreground">Day 8am–8pm · Night 8pm–8am</span>
        </div>
        <div className="flex flex-col gap-1">
          {WEEK.map(([key, label]) => (
            <div key={key} className="flex h-[42px] items-center gap-2">
              <span className="w-11 text-[13px] font-semibold text-foreground">{label}</span>
              <SlotButton on={slots[key].day} label="Day" onClick={() => flip(key, 'day')} />
              <SlotButton on={slots[key].night} label="Night" onClick={() => flip(key, 'night')} />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {freeCount === 0 ? 'Tap a slot to mark it free.' : `${freeCount} slot${freeCount === 1 ? '' : 's'} free each week.`}
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-semibold text-foreground">How far will you travel?</p>
        <div className="flex gap-1.5">
          {TRAVEL_RADII_KM.map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={km === radius}
              onClick={() => change(() => setRadius(km))}
              className={cn(
                'h-11 flex-1 rounded-[10px] text-[13px] transition-colors',
                km === radius ? 'bg-foreground font-bold text-background' : 'border border-input bg-card font-medium text-muted-foreground'
              )}
            >
              {km} km
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card px-3.5 py-3">
        <span className="text-[13px] text-muted-foreground">Minimum shift rate for 12 hours (₦)</span>
        <Input
          type="number"
          inputMode="numeric"
          min="1"
          step="500"
          value={minRate}
          onChange={(event) => change(() => setMinRate(event.target.value))}
          placeholder="No minimum"
          className="h-12 rounded-xl px-3.5 font-mono text-[15px]"
        />
        <span className="text-xs text-muted-foreground">
          {minRateKobo
            ? `You receive ${formatNaira(calculateNet(minRateKobo))} after the ${feePercent(PROFESSIONAL_FEE_RATE)}% fee.`
            : 'Hospitals can offer any amount. You can still decline.'}
        </span>
      </label>

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-foreground">Preferred areas</p>
        <div className="flex flex-wrap gap-2">
          {FCT_CITIES.map((city) => (
            <SelectChip
              key={city}
              selected={areas.includes(city)}
              onClick={() =>
                change(() => setAreas((prev) => (prev.includes(city) ? prev.filter((item) => item !== city) : [...prev, city])))
              }
            >
              {city}
            </SelectChip>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {message && !dirty ? (
        <p className="flex h-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-sm font-semibold text-foreground">
          {message}
        </p>
      ) : (
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || loading || Boolean(loadError)}
          className="h-12 rounded-xl bg-foreground text-[15px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save availability'}
        </button>
      )}
    </PageContainer>
  );
}

export default Availability;
