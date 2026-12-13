import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import PageContainer from '@/components/layout/PageContainer';
import EmptyState from '@/components/ui/EmptyState';
import { DarkHeader, RequestStatusPill, SetupNotice } from '@/features/booking/parts';
import {
  effectiveStatus,
  errorMessage,
  formatShiftWindow,
  isNotSetUp,
  PAY_WINDOW_HOURS,
  timeLeft,
} from '@/features/booking/bookingUtils';
import { useNow } from '@/features/booking/useNow';
import { useBookingActions, useProfessionalBookingRequests } from '@/hooks/useBooking';
import { PROFESSIONAL_FEE_RATE } from '@/constants/fees';
import { calculateNet, feePercent, formatNaira } from '@/utils/money';

const FACILITY_KIND = {
  clinic: 'Clinic',
  hospital: 'Hospital',
  pharmacy: 'Pharmacy',
  diagnostic_lab: 'Diagnostic lab',
};

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-3 text-[13px] text-muted-foreground">
      <span>{label}</span>
      <span className="text-right font-semibold text-foreground">{children}</span>
    </div>
  );
}

// Professional "Requests" tab: hospitals nearby asking for their time. Accepting
// does not commit them until the hospital pays.
function Requests() {
  const now = useNow();
  const { requests, loading, error, refetch } = useProfessionalBookingRequests({ pollMs: 30000 });
  const { respond, busy } = useBookingActions();
  const [actionError, setActionError] = useState({});

  async function answer(id, accept) {
    setActionError((prev) => ({ ...prev, [id]: null }));
    const { data: outcome, error: respondError } = await respond(id, accept);
    if (outcome === 'expired') {
      setActionError((prev) => ({ ...prev, [id]: 'This request has expired, so the hospital may ask someone else.' }));
    } else if (respondError) {
      setActionError((prev) => ({ ...prev, [id]: errorMessage(respondError, 'Could not send your answer. Please try again.') }));
    }
    await refetch();
  }

  const open = requests.filter((request) => ['requested', 'accepted', 'paid'].includes(effectiveStatus(request, now)));
  const closed = requests.filter((request) => !open.includes(request)).slice(0, 10);

  return (
    <PageContainer className="max-w-xl" gap="gap-3.5">
      <DarkHeader title="Requests" subtitle="Hospitals near you asking for your time." />

      {isNotSetUp(error) && <SetupNotice />}

      {loading && (
        <div className="flex flex-col gap-3" aria-busy="true">
          {[0, 1].map((key) => (
            <div key={key} className="h-[190px] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      )}

      {error && !isNotSetUp(error) && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          Could not load your requests. Please try again.
        </p>
      )}

      {!loading && !error && open.length === 0 && (
        <EmptyState icon={Inbox}>
          No requests right now. Keep your{' '}
          <Link to="/professional/availability" className="font-semibold text-primary-ink">
            availability
          </Link>{' '}
          up to date so hospitals nearby can find you.
        </EmptyState>
      )}

      {open.map((request) => {
        const status = effectiveStatus(request, now);
        const facility = Array.isArray(request.facility_profiles) ? request.facility_profiles[0] : request.facility_profiles;
        return (
          <div key={request.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-bold text-foreground">{facility?.facility_name ?? 'A facility'}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {FACILITY_KIND[facility?.facility_type] ?? 'Facility'}
                  {request.distance_km != null && ` · ${Number(request.distance_km).toFixed(1)} km from you`}
                </p>
              </div>
              <RequestStatusPill status={status === 'requested' ? 'new' : status} viewer="professional" />
            </div>
            <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
              <Row label="Shift">{formatShiftWindow(request.start_time, request.end_time)}</Row>
              <Row label="Role">{request.role_required}</Row>
              {status === 'paid' && facility?.address && <Row label="Address">{facility.address}</Row>}
              <div className="flex items-baseline justify-between text-[13px] text-muted-foreground">
                <span>You receive</span>
                <span className="font-mono text-base font-bold text-primary-ink tabular-nums">
                  {formatNaira(calculateNet(request.pay_rate_naira))}
                </span>
              </div>
              <p className="text-right text-[11px] text-muted-foreground">
                {formatNaira(request.pay_rate_naira)} shift, less the {feePercent(PROFESSIONAL_FEE_RATE)}% Locumii fee
              </p>
            </div>
            {request.requirements && (
              <p className="rounded-xl bg-muted/60 p-3 text-[13px] leading-relaxed text-foreground">{request.requirements}</p>
            )}

            {status === 'requested' && (
              <>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Reply within {timeLeft(request.accept_by, now).replace(' left', '')}. Accepting does not commit you yet: the shift is
                  confirmed only when the hospital pays, within {PAY_WINDOW_HOURS} hours.
                </p>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => answer(request.id, false)}
                    className="h-12 flex-1 rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground disabled:opacity-60"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => answer(request.id, true)}
                    className="h-12 flex-1 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
                  >
                    Accept
                  </button>
                </div>
              </>
            )}
            {status === 'accepted' && (
              <p className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-[13px] leading-relaxed text-foreground">
                <span className="font-bold">Accepted.</span> Waiting for the hospital to pay. You will be told the moment it is secured.
              </p>
            )}
            {status === 'paid' && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                The hospital has paid and the shift is in{' '}
                <Link to="/professional/my-shifts" className="font-semibold text-primary-ink">
                  My shifts
                </Link>
                . You are paid within 24 hours after you both confirm it is done.
              </p>
            )}
            {actionError[request.id] && <p className="text-sm text-destructive">{actionError[request.id]}</p>}
          </div>
        );
      })}

      {closed.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">Earlier</p>
          {closed.map((request) => {
            const facility = Array.isArray(request.facility_profiles) ? request.facility_profiles[0] : request.facility_profiles;
            return (
              <div key={request.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{facility?.facility_name ?? 'A facility'}</p>
                  <p className="truncate text-xs text-muted-foreground">{formatShiftWindow(request.start_time, request.end_time)}</p>
                </div>
                <RequestStatusPill status={effectiveStatus(request, now)} viewer="professional" />
              </div>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}

export default Requests;
