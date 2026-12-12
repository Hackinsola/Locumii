import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import FeeBreakdown from '@/components/payments/FeeBreakdown';
import { SwitchRow } from './parts';
import { SAMPLE_PROFESSIONALS, SAMPLE_RADIUS_KM } from './sampleData';
import { FACILITY_FEE_RATE } from '@/constants/fees';
import { calculateFacilityFee, calculateFacilityTotal, feePercent, formatNaira } from '@/utils/money';

const OFFER_KOBO = 2000000;

function FieldButton({ label, value, className }) {
  return (
    <div className={className}>
      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
      <button
        type="button"
        aria-label={`${label}: ${value}`}
        className="flex h-[52px] w-full items-center justify-between rounded-xl border border-input bg-card px-3.5 text-left text-[15px] font-medium text-foreground"
      >
        <span className="truncate">{value}</span>
        {label === 'Role' && <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />}
      </button>
    </div>
  );
}

// Screen 2 (hospital): posting a shift now shows who nearby is already free for it,
// with an option to invite them directly and still take bids. Example data.
function PostShiftScreen({ backPath, invitePath }) {
  const [openToBids, setOpenToBids] = useState(true);
  const nearby = SAMPLE_PROFESSIONALS.nurse.people;
  const fee = calculateFacilityFee(OFFER_KOBO);
  const total = calculateFacilityTotal(OFFER_KOBO);

  return (
    <div className="flex flex-col gap-3.5 pb-2">
      <div>
        <Link to={backPath} className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-primary-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to available list
        </Link>
        <h1 className="text-2xl leading-tight font-bold text-foreground">Post a shift</h1>
      </div>

      <div className="flex flex-col gap-3">
        <FieldButton label="Role" value="Registered nurse" />
        <div className="flex gap-3">
          <FieldButton className="min-w-0 flex-1" label="Date" value="Sat 12 Dec" />
          <FieldButton className="min-w-0 flex-1" label="Time" value="8pm – 8am" />
        </div>
        <FieldButton label="Your offer for the shift" value={formatNaira(OFFER_KOBO)} />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
        <div>
          <p className="text-[17px] font-bold text-foreground">5 available, within {SAMPLE_RADIUS_KM} km</p>
          <p className="mt-0.5 text-[13px] text-foreground/75">They are free for your time and live nearby.</p>
        </div>
        <div className="flex flex-col gap-2">
          {nearby.slice(0, 2).map((person) => (
            <div key={person.id} className="flex h-11 items-center gap-3">
              <InitialsAvatar name={person.name} size="sm" className="bg-card" />
              <span className="flex-1 text-sm font-semibold text-foreground">{person.name}</span>
              <span className="text-[13px] text-foreground/75 tabular-nums">{person.distanceKm.toFixed(1)} km</span>
            </div>
          ))}
          <p className="text-[13px] text-foreground/75">+ 3 more nearby</p>
        </div>
        <div className="border-t border-primary/25 pt-2">
          <SwitchRow
            title="Also open to bids"
            hint="9 more nearby at other times"
            checked={openToBids}
            onChange={setOpenToBids}
          />
        </div>
        <Link
          to={invitePath}
          className="flex h-12 items-center justify-center rounded-xl bg-foreground text-[15px] font-semibold text-background transition-opacity hover:opacity-90"
        >
          Invite these 5
        </Link>
      </div>

      <FeeBreakdown
        tone="plain"
        rows={[
          { label: 'Shift offer', value: formatNaira(OFFER_KOBO) },
          { label: `Locumii fee (${feePercent(FACILITY_FEE_RATE)}%)`, value: formatNaira(fee) },
        ]}
        total={{ label: 'You pay after someone accepts', value: formatNaira(total) }}
      />
    </div>
  );
}

export default PostShiftScreen;
