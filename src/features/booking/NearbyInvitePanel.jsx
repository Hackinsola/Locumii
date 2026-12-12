import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import { avatarUrl } from '@/hooks/useProfile';
import { useMyLocation, useNearbyProfessionals } from '@/hooks/useBooking';
import { ChipRow, SwitchRow } from './parts';
import { ROLE_TABS } from './bookingUtils';

const RADIUS_KM = 8;

// On Post a shift: who nearby is already free for this time, and an option to tell
// them about the shift once it is posted. The shift stays open to bids either way.
// Reports the specialty to invite (or null) through onInviteChange.
function NearbyInvitePanel({ start, end, onInviteChange }) {
  const { location, loading: locationLoading, error: locationError } = useMyLocation();
  const [specialty, setSpecialty] = useState('doctor');
  const [invite, setInvite] = useState(true);
  const valid = Boolean(start && end && end > start);

  const { people, loading, error } = useNearbyProfessionals({
    specialty,
    start: valid ? start : null,
    end: valid ? end : null,
    radiusKm: RADIUS_KM,
    enabled: Boolean(location) && valid,
  });
  const free = people.filter((person) => person.free_for_shift);
  const usable = Boolean(location) && valid && !error;

  useEffect(() => {
    onInviteChange(usable && invite && free.length > 0 ? specialty : null);
  }, [usable, invite, free.length, specialty, onInviteChange]);

  // Before the nearby-booking database update, say nothing on Post a shift.
  if (locationLoading || locationError) {
    return null;
  }

  if (!location) {
    return (
      <p className="rounded-2xl border border-border bg-card px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        Want to see who is free nearby?{' '}
        <Link to="/facility/nearby" className="font-semibold text-primary-ink">
          Set your location on the Nearby tab
        </Link>
        .
      </p>
    );
  }

  if (!valid || error) {
    return null;
  }

  const tab = ROLE_TABS.find((item) => item.key === specialty);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
      <ChipRow
        label="Who do you need"
        options={ROLE_TABS.map((item) => ({ key: item.key, label: item.label }))}
        value={specialty}
        onChange={setSpecialty}
      />
      <div>
        <p className="text-[17px] font-bold text-foreground">
          {loading
            ? 'Checking who is free…'
            : free.length > 0
              ? `${free.length} ${free.length === 1 ? tab.single : tab.plural} available, within ${RADIUS_KM} km`
              : `No ${tab.plural} marked free nearby for this time`}
        </p>
        <p className="mt-0.5 text-[13px] text-foreground/75">
          {free.length > 0 ? 'They are free for your time and live nearby.' : 'Anyone can still bid once you post.'}
        </p>
      </div>
      {free.length > 0 && (
        <div className="flex flex-col gap-2">
          {free.slice(0, 2).map((person) => (
            <div key={person.professional_id} className="flex h-11 items-center gap-3">
              <InitialsAvatar name={person.full_name} src={avatarUrl(person.avatar_path)} size="sm" className="bg-card" />
              <span className="flex-1 truncate text-sm font-semibold text-foreground">{person.full_name}</span>
              <span className="text-[13px] text-foreground/75 tabular-nums">{Number(person.distance_km).toFixed(1)} km</span>
            </div>
          ))}
          {free.length > 2 && <p className="text-[13px] text-foreground/75">+ {free.length - 2} more nearby</p>}
          <div className="border-t border-primary/25 pt-2">
            <SwitchRow
              title={free.length === 1 ? 'Tell them about this shift' : `Tell these ${free.length} about this shift`}
              hint="They get a text and can bid. Anyone else can still bid too."
              checked={invite}
              onChange={setInvite}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default NearbyInvitePanel;
