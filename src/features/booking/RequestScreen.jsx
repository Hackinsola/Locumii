import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Phone } from 'lucide-react';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import FeeBreakdown from '@/components/payments/FeeBreakdown';
import { Button } from '@/components/ui/button';
import { StatusPanel, StepProgress } from './parts';
import { ACCEPT_WINDOW_HOURS, PAY_WINDOW_HOURS, SAMPLE_SHIFT } from './sampleData';
import { FACILITY_FEE_RATE } from '@/constants/fees';
import { calculateFacilityFee, calculateFacilityTotal, feePercent, formatNaira } from '@/utils/money';

const STEP_LABELS = ['Requested', 'Accepted', 'Paid', 'Shift done'];
const HEADINGS = { 1: 'Request sent', 2: 'Pay to secure it', 3: 'You are booked' };

// Screen 3 (hospital): one booking from request to secured. In this example the
// steps advance with buttons and no money moves; the real flow waits for the
// professional's answer and charges through Paystack.
function RequestScreen({ person, backPath }) {
  const [step, setStep] = useState(1);
  const firstName = person.name.split(' ')[0];
  const fee = calculateFacilityFee(person.rateKobo);
  const total = calculateFacilityTotal(person.rateKobo);

  return (
    <div className="flex flex-col gap-3.5 pb-2">
      <div>
        <Link to={backPath} className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-primary-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to available list
        </Link>
        <h1 className="text-2xl leading-tight font-bold text-foreground">{HEADINGS[step]}</h1>
      </div>

      <StepProgress labels={STEP_LABELS} current={step} />

      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex items-center gap-3">
          <InitialsAvatar name={person.name} />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-foreground">{person.name}</p>
            <p className="text-[13px] text-muted-foreground">
              {person.role} · {person.detail} · {person.distanceKm.toFixed(1)} km away
            </p>
          </div>
        </div>
        <div className="flex justify-between border-t border-border pt-2.5 text-[13px] text-muted-foreground">
          <span>Shift</span>
          <span className="font-semibold text-foreground">{SAMPLE_SHIFT.label}</span>
        </div>
      </div>

      {step === 1 && (
        <>
          <StatusPanel tone="waiting" title="Request sent">
            {firstName} has {ACCEPT_WINDOW_HOURS} hours to accept. You pay only after they accept, so nothing is charged yet.
          </StatusPanel>
          <Button variant="outline" className="h-12 rounded-xl border-[1.5px] border-foreground text-sm font-semibold" onClick={() => setStep(2)}>
            See the next step (example)
          </Button>
        </>
      )}

      {step === 2 && (
        <>
          <StatusPanel tone="success" title={`${firstName} accepted`}>
            Pay within {PAY_WINDOW_HOURS} hours to secure the shift. Their phone number and your shift details unlock once you pay.
          </StatusPanel>
          <FeeBreakdown
            tone="plain"
            rows={[
              { label: 'Shift', value: formatNaira(person.rateKobo) },
              { label: `Locumii fee (${feePercent(FACILITY_FEE_RATE)}%)`, value: formatNaira(fee) },
            ]}
            total={{ label: 'Total', value: formatNaira(total) }}
          />
          <Button className="h-[52px] rounded-xl text-base font-bold" onClick={() => setStep(3)}>
            Pay {formatNaira(total)} securely
          </Button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            You pay through Paystack by card, transfer or USSD. Locumii holds the money until you both confirm the shift is done.
            In this example no payment is taken.
          </p>
        </>
      )}

      {step === 3 && (
        <>
          <StatusPanel tone="done" title="Shift secured">
            {formatNaira(total)} is held securely. Contact is now unlocked.
          </StatusPanel>
          <div className="flex gap-2.5">
            <Button className="h-12 flex-1 rounded-xl bg-foreground text-sm font-semibold text-background hover:bg-foreground/90">
              <MessageCircle className="size-4" aria-hidden="true" />
              Message {firstName}
            </Button>
            <Button variant="outline" className="h-12 flex-1 rounded-xl border-[1.5px] border-foreground text-sm font-semibold">
              <Phone className="size-4" aria-hidden="true" />
              Call
            </Button>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3.5">
            <p className="text-[13px] font-semibold text-foreground">What happens next</p>
            <ol className="flex flex-col gap-1 text-[13px] leading-relaxed text-muted-foreground">
              <li>1. {firstName} arrives and works the shift.</li>
              <li>2. You both confirm it is done.</li>
              <li>3. {firstName} is paid within 24 hours.</li>
            </ol>
          </div>
        </>
      )}
    </div>
  );
}

export default RequestScreen;
