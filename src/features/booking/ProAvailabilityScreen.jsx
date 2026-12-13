import { useState } from 'react';
import { DarkHeader, SwitchRow } from './parts';
import { TRAVEL_RADII_KM } from './sampleData';
import { PROFESSIONAL_FEE_RATE } from '@/constants/fees';
import { calculateNet, feePercent, formatNaira } from '@/utils/money';
import { cn } from '@/lib/utils';

const DAYS = [
  ['mon', 'Mon'],
  ['tue', 'Tue'],
  ['wed', 'Wed'],
  ['thu', 'Thu'],
  ['fri', 'Fri'],
  ['sat', 'Sat'],
  ['sun', 'Sun'],
];
const MIN_RATE_KOBO = 2000000;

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

// Screen 4 (professional): the week's day and night slots, "available tonight",
// travel radius and minimum rate. Example state only; nothing is saved yet.
function ProAvailabilityScreen() {
  const [slots, setSlots] = useState({ fri_night: true, sat_night: true, sun_day: true });
  const [tonight, setTonight] = useState(true);
  const [radius, setRadius] = useState(8);
  const [confirmed, setConfirmed] = useState(false);

  function flip(key) {
    setSlots((prev) => ({ ...prev, [key]: !prev[key] }));
    setConfirmed(false);
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <DarkHeader title="My availability" subtitle="Only verified facilities near you can see this." />

      <SwitchRow
        title="Available tonight"
        hint="Shown at the top for urgent requests"
        checked={tonight}
        onChange={setTonight}
      />

      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-foreground">This week</span>
          <span className="text-xs text-muted-foreground">Tap to switch on or off</span>
        </div>
        <div className="flex flex-col gap-1">
          {DAYS.map(([key, label]) => (
            <div key={key} className="flex h-[42px] items-center gap-2">
              <span className="w-11 text-[13px] font-semibold text-foreground">{label}</span>
              <SlotButton on={!!slots[`${key}_day`]} label="Day" onClick={() => flip(`${key}_day`)} />
              <SlotButton on={!!slots[`${key}_night`]} label="Night" onClick={() => flip(`${key}_night`)} />
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-semibold text-foreground">How far will you travel?</p>
        <div className="flex gap-1.5">
          {TRAVEL_RADII_KM.map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={km === radius}
              onClick={() => setRadius(km)}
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

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-2.5">
        <span className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted-foreground">Minimum shift rate (12h)</span>
          <span className="text-xs text-muted-foreground">
            You receive {formatNaira(calculateNet(MIN_RATE_KOBO))} after the {feePercent(PROFESSIONAL_FEE_RATE)}% fee
          </span>
        </span>
        <span className="font-mono text-[15px] font-bold text-foreground tabular-nums">{formatNaira(MIN_RATE_KOBO)}</span>
      </div>

      {confirmed ? (
        <p className="flex h-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-sm font-semibold text-foreground">
          Confirmed. Shown until Sunday night.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmed(true)}
          className="h-12 rounded-xl bg-foreground text-[15px] font-semibold text-background transition-opacity hover:opacity-90"
        >
          Confirm this week
        </button>
      )}
    </div>
  );
}

export default ProAvailabilityScreen;
