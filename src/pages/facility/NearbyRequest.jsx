import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarCheck, Phone } from 'lucide-react';
import PageContainer from '@/components/layout/PageContainer';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import FeeBreakdown from '@/components/payments/FeeBreakdown';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ChipRow, SetupNotice, StatusPanel, StepProgress } from '@/features/booking/parts';
import {
  ACCEPT_WINDOW_HOURS,
  DEFAULT_OFFER_KOBO,
  defaultWhen,
  effectiveStatus,
  errorMessage,
  formatShiftWindow,
  PAY_WINDOW_HOURS,
  ROLE_TABS,
  slotWindow,
  SPECIALTY_LABEL,
  timeLeft,
  upcomingDates,
  isNotSetUp,
} from '@/features/booking/bookingUtils';
import { useNow } from '@/features/booking/useNow';
import { useBookingActions, useFacilityBookingRequests, useNearbyProfessional } from '@/hooks/useBooking';
import { avatarUrl } from '@/hooks/useProfile';
import { FACILITY_FEE_RATE, PROFESSIONAL_FEE_RATE } from '@/constants/fees';
import {
  calculateFacilityFee,
  calculateFacilityTotal,
  calculateNet,
  feePercent,
  formatNaira,
  koboToNaira,
  nairaToKobo,
} from '@/utils/money';

const STEP_LABELS = ['Requested', 'Accepted', 'Paid', 'Shift done'];
const SLOTS = [
  { key: 'day', label: 'Day · 8am–8pm' },
  { key: 'night', label: 'Night · 8pm–8am' },
];

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

// Request one professional from the Nearby tab, then follow the booking through
// accept (2 hours), pay (2 hours) and secured.
function NearbyRequest() {
  const { proId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const now = useNow();

  const initialWhen = useMemo(() => {
    const fallback = defaultWhen();
    const date = params.get('date');
    const slot = params.get('slot');
    return {
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : fallback.date,
      slot: slot === 'day' || slot === 'night' ? slot : fallback.slot,
    };
  }, [params]);

  const [when, setWhen] = useState(initialWhen);
  const shiftWindow = useMemo(() => slotWindow(when.date, when.slot), [when]);
  const { person, loading: personLoading, error: personError } = useNearbyProfessional(proId, shiftWindow);
  const {
    requests,
    loading: requestsLoading,
    error: requestsError,
    refetch,
  } = useFacilityBookingRequests({
    professionalId: proId,
    pollMs: 15000,
  });
  const { createRequest, cancel, pay, busy } = useBookingActions();

  const [selectedId, setSelectedId] = useState(params.get('request'));
  const [askAgain, setAskAgain] = useState(false);
  const [roleText, setRoleText] = useState(null);
  const [offerNaira, setOfferNaira] = useState(null);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState(null);
  const [actionError, setActionError] = useState(null);

  const selected =
    requests.find((request) => request.id === selectedId) ??
    requests.find((request) => ['requested', 'accepted'].includes(effectiveStatus(request, now))) ??
    // A paid booking for a shift that has not ended yet stays on screen, so the
    // hospital sees "You are booked" and the phone number after paying.
    requests.find(
      (request) => effectiveStatus(request, now) === 'paid' && new Date(request.end_time).getTime() > now,
    ) ??
    null;
  const status = effectiveStatus(selected, now);
  const showForm = !selected || (askAgain && !['requested', 'accepted'].includes(status));

  const pro = first(selected?.professional_profiles);
  const name = person?.full_name ?? pro?.full_name ?? 'Professional';
  const firstName = name.split(' ')[0];
  const specialty = person?.specialty ?? pro?.specialty;
  const tab = ROLE_TABS.find((item) => item.key === (specialty ?? params.get('role')));
  const minRate = person?.min_rate_naira ?? null;
  const defaultOffer = minRate ?? DEFAULT_OFFER_KOBO;
  const offerKobo = offerNaira === null ? defaultOffer : nairaToKobo(offerNaira || 0);
  const role = roleText ?? tab?.defaultRole ?? '';

  async function handleSend(event) {
    event.preventDefault();
    setFormError(null);
    if (!role.trim()) {
      setFormError('Add a role for the shift.');
      return;
    }
    if (!offerKobo || offerKobo <= 0) {
      setFormError('Add your offer for the shift.');
      return;
    }
    if (minRate && offerKobo < minRate) {
      setFormError(`${firstName}'s minimum is ${formatNaira(minRate)}.`);
      return;
    }
    const { data, error } = await createRequest({
      professionalId: proId,
      roleRequired: role.trim(),
      start: shiftWindow.start,
      end: shiftWindow.end,
      payRateKobo: offerKobo,
      requirements: notes.trim(),
    });
    if (error) {
      setFormError(errorMessage(error, 'Could not send the request. Please try again.'));
      return;
    }
    setAskAgain(false);
    setSelectedId(data);
    await refetch();
  }

  async function handleCancel() {
    setActionError(null);
    const { error } = await cancel(selected.id);
    if (error) {
      setActionError(errorMessage(error, 'Could not cancel the request.'));
    }
    await refetch();
  }

  async function handlePay() {
    setActionError(null);
    setSelectedId(selected.id);
    const result = await pay(selected);
    if (result.error) {
      setActionError(errorMessage(result.error, 'Payment could not be completed.'));
    }
    await refetch();
  }

  const loading = personLoading || requestsLoading;
  if (isNotSetUp(personError) || isNotSetUp(requestsError)) {
    return (
      <PageContainer className="max-w-xl">
        <BackLink />
        <SetupNotice />
      </PageContainer>
    );
  }
  if (!loading && !person && !selected) {
    return (
      <PageContainer className="max-w-xl">
        <BackLink />
        <StatusPanel tone="waiting" title="Not available right now">
          This professional is not taking requests in your area at the moment. Pick someone else nearby.
        </StatusPanel>
      </PageContainer>
    );
  }

  const step = status === 'paid' ? 3 : status === 'accepted' ? 2 : status === 'requested' ? 1 : 0;
  const rate = selected?.pay_rate_naira ?? offerKobo;
  const distance = person?.distance_km ?? selected?.distance_km;

  return (
    <PageContainer className="max-w-xl" gap="gap-3.5">
      <div>
        <BackLink />
        <h1 className="text-2xl leading-tight font-bold text-foreground">
          {showForm
            ? `Request ${firstName}`
            : { requested: 'Request sent', accepted: 'Pay to secure it', paid: 'You are booked' }[status] ??
              'Request closed'}
        </h1>
      </div>

      {!showForm && step > 0 && <StepProgress labels={STEP_LABELS} current={step} />}

      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex items-center gap-3">
          <InitialsAvatar name={name} src={avatarUrl(person?.avatar_path ?? pro?.avatar_path)} />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-foreground">{name}</p>
            <p className="text-[13px] text-muted-foreground">
              {SPECIALTY_LABEL[specialty] ?? 'Professional'}
              {distance != null && ` · ${Number(distance).toFixed(1)} km away`}
            </p>
          </div>
        </div>
        {selected && !showForm && (
          <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-[13px] text-muted-foreground">
            <span>Shift</span>
            <span className="text-right font-semibold text-foreground">
              {formatShiftWindow(selected.start_time, selected.end_time)}
            </span>
          </div>
        )}
        {showForm && minRate && (
          <p className="border-t border-border pt-2.5 text-[13px] text-muted-foreground">
            Minimum rate for 12 hours: <span className="font-semibold text-foreground">{formatNaira(minRate)}</span>
          </p>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSend} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Role</span>
            <Input
              value={role}
              onChange={(event) => setRoleText(event.target.value)}
              className="h-[52px] rounded-xl px-3.5 text-[15px]"
              placeholder="e.g. Registered nurse"
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Day</span>
            <ChipRow label="Day" options={upcomingDates()} value={when.date} onChange={(date) => setWhen((prev) => ({ ...prev, date }))} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Shift</span>
            <ChipRow label="Shift" options={SLOTS} value={when.slot} onChange={(slot) => setWhen((prev) => ({ ...prev, slot }))} />
            {person && !person.free_for_shift && (
              <p className="text-xs text-muted-foreground">
                {firstName} has not marked this time as free. You can still ask.
              </p>
            )}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Your offer for the shift (₦)</span>
            <Input
              type="number"
              inputMode="numeric"
              min={minRate ? koboToNaira(minRate) : 1}
              step="500"
              value={offerNaira === null ? koboToNaira(defaultOffer) : offerNaira}
              onChange={(event) => setOfferNaira(event.target.value)}
              className="h-[52px] rounded-xl px-3.5 font-mono text-[15px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Notes for {firstName} (optional)</span>
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={500}
              className="rounded-xl"
              placeholder="Ward, who to ask for, anything to bring"
            />
          </label>

          <FeeBreakdown
            tone="plain"
            rows={[
              { label: 'Shift offer', value: formatNaira(offerKobo || 0) },
              { label: `Locumii fee (${feePercent(FACILITY_FEE_RATE)}%)`, value: formatNaira(calculateFacilityFee(offerKobo || 0)) },
            ]}
            total={{ label: 'You pay after they accept', value: formatNaira(calculateFacilityTotal(offerKobo || 0)) }}
            note={`${firstName} receives ${formatNaira(calculateNet(offerKobo || 0))} after their ${feePercent(PROFESSIONAL_FEE_RATE)}% fee.`}
          />

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <button
            type="submit"
            disabled={busy}
            className="h-[52px] rounded-xl bg-foreground text-base font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Sending…' : `Send request to ${firstName}`}
          </button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {firstName} has {ACCEPT_WINDOW_HOURS} hours to accept. Nothing is charged until they accept and you choose to pay.
          </p>
        </form>
      )}

      {!showForm && status === 'requested' && (
        <>
          <StatusPanel tone="waiting" title="Waiting for an answer">
            {firstName} has {timeLeft(selected.accept_by, now).replace(' left', '')} to accept. You pay only after they accept, so
            nothing is charged yet.
          </StatusPanel>
          <button
            type="button"
            onClick={handleCancel}
            disabled={busy}
            className="h-12 rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground disabled:opacity-60"
          >
            Cancel request
          </button>
        </>
      )}

      {!showForm && status === 'accepted' && (
        <>
          <StatusPanel tone="success" title={`${firstName} accepted`}>
            Pay within {selected.pay_by ? timeLeft(selected.pay_by, now).replace(' left', '') : `${PAY_WINDOW_HOURS} hours`} to secure
            the shift. Their phone number unlocks once you pay.
          </StatusPanel>
          <FeeBreakdown
            tone="plain"
            rows={[
              { label: 'Shift', value: formatNaira(rate) },
              { label: `Locumii fee (${feePercent(FACILITY_FEE_RATE)}%)`, value: formatNaira(calculateFacilityFee(rate)) },
            ]}
            total={{ label: 'Total', value: formatNaira(calculateFacilityTotal(rate)) }}
          />
          <button
            type="button"
            onClick={handlePay}
            disabled={busy}
            className="h-[52px] rounded-xl bg-primary text-base font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Opening payment…' : `Pay ${formatNaira(calculateFacilityTotal(rate))} securely`}
          </button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            You pay through Paystack by card, transfer or USSD. Locumii holds the money until you both confirm the shift is done.
          </p>
          <button type="button" onClick={handleCancel} disabled={busy} className="h-11 text-sm font-semibold text-muted-foreground">
            Cancel request
          </button>
        </>
      )}

      {!showForm && status === 'paid' && (
        <>
          <StatusPanel tone="done" title="Shift secured">
            {formatNaira(calculateFacilityTotal(rate))} is held securely. Contact is now unlocked.
          </StatusPanel>
          <div className="flex gap-2.5">
            {pro?.phone && (
              <a
                href={`tel:${pro.phone}`}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background"
              >
                <Phone className="size-4" aria-hidden="true" />
                Call {firstName}
              </a>
            )}
            <button
              type="button"
              onClick={() => navigate('/facility/shifts')}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground"
            >
              <CalendarCheck className="size-4" aria-hidden="true" />
              Open in My shifts
            </button>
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

      {!showForm && ['declined', 'cancelled', 'expired'].includes(status) && (
        <>
          <StatusPanel tone="waiting" title={{ declined: `${firstName} can't make it`, cancelled: 'Request cancelled', expired: 'Request expired' }[status]}>
            {status === 'declined' && 'Nothing was charged. Ask someone else nearby, or try another time.'}
            {status === 'cancelled' && 'Nothing was charged.'}
            {status === 'expired' && 'The time to answer or pay ran out, so nothing was charged.'}
          </StatusPanel>
          {person && (
            <button
              type="button"
              onClick={() => setAskAgain(true)}
              className="h-12 rounded-xl bg-foreground text-sm font-semibold text-background"
            >
              Ask {firstName} for another time
            </button>
          )}
        </>
      )}

      {actionError && <p className="text-sm text-destructive">{actionError}</p>}
    </PageContainer>
  );
}

function BackLink() {
  return (
    <Link to="/facility/nearby" className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-primary-ink">
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to available list
    </Link>
  );
}

export default NearbyRequest;
