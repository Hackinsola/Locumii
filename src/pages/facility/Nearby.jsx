import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, SlidersHorizontal, UserSearch } from 'lucide-react';
import PageContainer from '@/components/layout/PageContainer';
import EmptyState from '@/components/ui/EmptyState';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import {
  ChipRow,
  DarkHeader,
  LiveProCard,
  LocationCard,
  RequestStatusPill,
  RoleTabs,
  SetupNotice,
} from '@/features/booking/parts';
import {
  defaultWhen,
  effectiveStatus,
  errorMessage,
  formatShiftWindow,
  ROLE_TABS,
  slotWindow,
  TRAVEL_RADII_KM,
  upcomingDates,
  whenLabel,
  isNotSetUp,
} from '@/features/booking/bookingUtils';
import { useAuth } from '@/hooks/useAuth';
import { useOwnFacilityProfile, avatarUrl } from '@/hooks/useProfile';
import { useFacilityBookingRequests, useMyLocation, useNearbyProfessionals } from '@/hooks/useBooking';

const SLOTS = [
  { key: 'day', label: 'Day · 8am–8pm' },
  { key: 'night', label: 'Night · 8pm–8am' },
];

// Hospital "Nearby" tab: verified professionals who are free for the chosen shift
// and live close by, plus the facility's open requests.
function Nearby() {
  const { userId } = useAuth();
  const { profile, loading: profileLoading } = useOwnFacilityProfile(userId);
  const { location, loading: locationLoading, saving, error: locationError, saveFromDevice } = useMyLocation();
  const [role, setRole] = useState('doctor');
  const [when, setWhen] = useState(() => defaultWhen());
  const [radius, setRadius] = useState(8);
  const [showFilters, setShowFilters] = useState(false);

  const shiftWindow = useMemo(() => slotWindow(when.date, when.slot), [when]);
  const verified = Boolean(profile?.is_verified);
  const ready = verified && Boolean(location);

  const { people, loading, error } = useNearbyProfessionals({
    specialty: role,
    start: shiftWindow.start,
    end: shiftWindow.end,
    radiusKm: radius,
    enabled: ready,
  });
  const { requests, error: requestsError } = useFacilityBookingRequests({ pollMs: 30000 });
  const notSetUp = isNotSetUp(locationError) || isNotSetUp(requestsError) || isNotSetUp(error);

  const live = requests.filter((request) => ['requested', 'accepted'].includes(effectiveStatus(request)));
  const hasPaid = requests.some((request) => request.status === 'paid');
  const openIds = new Set(live.map((request) => request.professional_id));
  const tab = ROLE_TABS.find((item) => item.key === role);
  const label = whenLabel(when.date, when.slot);
  const freeCount = people.filter((person) => person.free_for_shift).length;
  const area = profile?.city ?? 'your facility';
  const query = `?date=${when.date}&slot=${when.slot}&role=${role}`;

  if (notSetUp) {
    return (
      <PageContainer className="max-w-xl" gap="gap-3">
        <DarkHeader title={`Near you: ${area}`} subtitle="Find verified professionals close by" />
        <SetupNotice />
        <PostShiftLink />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="max-w-xl" gap="gap-3">
      <DarkHeader
        aside={verified ? 'Verified facility' : undefined}
        title={`Near you: ${area}`}
        subtitle={location ? `Within ${radius} km · ${label}` : 'Find verified professionals close by'}
      >
        <RoleTabs tabs={ROLE_TABS} value={role} onChange={setRole} />
      </DarkHeader>

      {!profileLoading && !verified && (
        <div className="rounded-2xl border border-brand-accent/30 bg-brand-accent-light p-4 text-sm leading-relaxed text-foreground">
          <p className="font-bold">Your facility is being verified</p>
          <p className="mt-1 text-foreground/80">
            Nearby professionals show once Locumii has verified your facility. You can still post a shift in the meantime.
          </p>
        </div>
      )}

      {verified && !locationLoading && !location && (
        <LocationCard
          title="Set your facility's location"
          body="Locumii uses it to show who lives nearby. Professionals only see how far away you are."
          saving={saving}
          error={locationError?.message}
          onUse={saveFromDevice}
        />
      )}

      {live.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">Your open requests</p>
          {live.map((request) => {
            const pro = Array.isArray(request.professional_profiles)
              ? request.professional_profiles[0]
              : request.professional_profiles;
            return (
              <Link
                key={request.id}
                to={`/facility/nearby/${request.professional_id}?request=${request.id}`}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 transition-colors hover:bg-muted/50"
              >
                <InitialsAvatar name={pro?.full_name} src={avatarUrl(pro?.avatar_path)} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{pro?.full_name ?? 'Professional'}</p>
                  <p className="truncate text-xs text-muted-foreground">{formatShiftWindow(request.start_time, request.end_time)}</p>
                </div>
                <RequestStatusPill status={effectiveStatus(request)} />
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      )}

      {ready && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-muted-foreground">
              {label} · {radius} km
            </span>
            <button
              type="button"
              onClick={() => setShowFilters((value) => !value)}
              aria-expanded={showFilters}
              className="inline-flex h-11 items-center gap-1.5 text-[13px] font-semibold text-primary-ink"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              {showFilters ? 'Done' : 'Edit filters'}
            </button>
          </div>

          {showFilters && (
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5">
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Day</p>
                <ChipRow
                  label="Day"
                  options={upcomingDates()}
                  value={when.date}
                  onChange={(date) => setWhen((prev) => ({ ...prev, date }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Shift</p>
                <ChipRow
                  label="Shift"
                  options={SLOTS}
                  value={when.slot}
                  onChange={(slot) => setWhen((prev) => ({ ...prev, slot }))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Distance</p>
                <ChipRow
                  label="Distance"
                  options={TRAVEL_RADII_KM.map((km) => ({ key: km, label: `${km} km` }))}
                  value={radius}
                  onChange={setRadius}
                />
              </div>
            </div>
          )}

          {!loading && !error && people.length > 0 && (
            <p className="text-[15px] font-semibold text-foreground">
              {freeCount > 0
                ? `${freeCount} ${freeCount === 1 ? tab.single : tab.plural} free ${label} within ${radius} km`
                : `No ${tab.plural} marked free ${label}. You can still ask the ${people.length} nearby.`}
            </p>
          )}

          {loading && (
            <div className="flex flex-col gap-2.5" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-[148px] animate-pulse rounded-2xl bg-muted" />
              ))}
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {errorMessage(error, 'Could not load nearby professionals. Please try again.')}
            </p>
          )}

          {!loading && !error && people.length === 0 && (
            <EmptyState icon={UserSearch}>
              No verified {tab.plural} within {radius} km yet. Try a wider distance, or post a shift so anyone can apply.
            </EmptyState>
          )}

          {!loading && !error && people.length > 0 && (
            <div className="flex flex-col gap-2.5">
              {people.map((person) => (
                <LiveProCard
                  key={person.professional_id}
                  person={person}
                  freeLabel={label}
                  hasOpenRequest={openIds.has(person.professional_id)}
                  requestTo={`/facility/nearby/${person.professional_id}${query}`}
                />
              ))}
            </div>
          )}
        </>
      )}

      {hasPaid && (
        <p className="text-xs text-muted-foreground">
          Secured bookings move to{' '}
          <Link to="/facility/shifts" className="font-semibold text-primary-ink">
            My shifts
          </Link>
          .
        </p>
      )}

      <PostShiftLink />
    </PageContainer>
  );
}

function PostShiftLink() {
  return (
    <Link
      to="/facility/post-shift"
      className="mt-1 flex h-11 items-center justify-center rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground transition-colors hover:bg-muted"
    >
      Post a shift instead
    </Link>
  );
}

export default Nearby;
