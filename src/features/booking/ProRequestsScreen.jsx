import { useState } from 'react';
import { DarkHeader } from './parts';
import { PAY_WINDOW_HOURS, SAMPLE_REQUESTS } from './sampleData';
import { calculateNet, formatNaira } from '@/utils/money';
import { cn } from '@/lib/utils';

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-3 text-[13px] text-muted-foreground">
      <span>{label}</span>
      <span className="text-right font-semibold text-foreground">{children}</span>
    </div>
  );
}

// Screen 5 (professional): hospitals nearby asking for their time. Accepting does not
// commit them until the hospital pays. Example requests.
function ProRequestsScreen() {
  const [answers, setAnswers] = useState({});

  return (
    <div className="flex flex-col gap-3.5 pb-2">
      <DarkHeader title="Requests" subtitle="Hospitals near you asking for your time." />

      {SAMPLE_REQUESTS.map((request) => {
        const answer = answers[request.id];
        const take = formatNaira(calculateNet(request.rateKobo));
        const isNew = request.status === 'new';
        return (
          <div key={request.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-bold text-foreground">{request.facility}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {request.kind} · {request.distanceKm.toFixed(1)} km from you
                </p>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-lg px-2 py-1 text-xs font-semibold',
                  isNew ? 'border border-brand-accent/30 bg-brand-accent-light text-primary-foreground' : 'bg-primary-ink text-white'
                )}
              >
                {isNew ? 'New' : 'Secured'}
              </span>
            </div>
            <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
              <Row label="Shift">{request.shift}</Row>
              <Row label="Role">{request.role}</Row>
              <div className="flex items-baseline justify-between text-[13px] text-muted-foreground">
                <span>You receive</span>
                <span className="font-mono text-base font-bold text-primary-ink tabular-nums">{take}</span>
              </div>
            </div>

            {isNew && !answer && (
              <>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Accepting does not commit you yet. The shift is confirmed only when the hospital pays, within {PAY_WINDOW_HOURS} hours.
                </p>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [request.id]: 'declined' }))}
                    className="h-12 flex-1 rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [request.id]: 'accepted' }))}
                    className="h-12 flex-1 rounded-xl bg-primary text-sm font-bold text-primary-foreground"
                  >
                    Accept
                  </button>
                </div>
              </>
            )}
            {answer === 'accepted' && (
              <p className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-[13px] leading-relaxed text-foreground">
                <span className="font-bold">Accepted.</span> Waiting for the hospital to pay. You will be told the moment it is secured.
              </p>
            )}
            {answer === 'declined' && (
              <p className="rounded-xl border border-border bg-muted p-3 text-[13px] leading-relaxed text-muted-foreground">
                Declined. The hospital can ask someone else.
              </p>
            )}
            {!isNew && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                The hospital has paid. You are paid within 24 hours after the shift is confirmed.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default ProRequestsScreen;
