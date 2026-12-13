import { Link } from 'react-router-dom';
import { LocateFixed, ShieldCheck, Star } from 'lucide-react';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import { formatNaira, calculateFacilityTotal } from '@/utils/money';
import { avatarUrl } from '@/hooks/useProfile';
import { monthYear, SPECIALTY_LABEL } from './bookingUtils';
import { cn } from '@/lib/utils';
import HeaderBand from '@/components/layout/HeaderBand';

// Shared pieces of the availability-first booking screens. Sizes follow the design:
// 44px+ touch targets, 14–16px cards, the dark header band for screen titles.

// Dark band at the top of a booking screen (shared with the rest of the app).
export function DarkHeader(props) {
  return <HeaderBand {...props} />;
}

// Shown instead of a booking page's content while the database update that
// adds nearby booking (migration 044) has not been applied.
export function SetupNotice() {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-sm leading-relaxed text-foreground">
      <p className="font-bold">Nearby booking is almost ready</p>
      <p className="mt-1 text-muted-foreground">
        It switches on once the latest Locumii database update is applied. Everything else in the app works as
        usual.
      </p>
    </div>
  );
}

// Segmented role picker inside the dark header (Doctors / Nurses / Pharmacy / Lab).
export function RoleTabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1.5" role="tablist" aria-label="Role">
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={cn(
              'h-11 flex-1 rounded-xl text-[13px] transition-colors',
              active
                ? 'bg-brand-green font-bold text-brand-primary'
                : 'border border-white/20 bg-white/10 font-medium text-white/85 hover:bg-white/15'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

// Small amber label that marks example content, so nobody mistakes it for real people.
export function SampleNotice({ children = 'Example profiles. Real ones show once professionals set their availability.' }) {
  return (
    <p className="rounded-xl border border-brand-accent/30 bg-brand-accent-light px-3 py-2 text-xs leading-snug text-foreground">
      {children}
    </p>
  );
}

// One available professional: initials, name, role, distance, licence line, all-in
// price for the hospital and the Request action.
export function ProCard({ person, requestTo, whenLabel }) {
  const allIn = formatNaira(calculateFacilityTotal(person.rateKobo));
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex items-center gap-3">
        <InitialsAvatar name={person.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-foreground">{person.name}</p>
          <p className="truncate text-[13px] text-muted-foreground">
            {person.role} · {person.detail}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] font-semibold text-foreground tabular-nums">{person.distanceKm.toFixed(1)} km</p>
          <p className="text-xs text-muted-foreground">away</p>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs font-medium text-primary-ink">
        <ShieldCheck className="size-4" aria-hidden="true" />
        Licence verified · valid to {person.licenceValidTo}
      </p>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            <span className="font-mono tabular-nums">{allIn}</span> all-in / 12h
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Free {whenLabel} · {person.rating.toFixed(1)} ({person.shifts} shifts)
          </p>
        </div>
        <Link
          to={requestTo}
          className="flex h-11 shrink-0 items-center justify-center rounded-xl bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
        >
          Request
        </Link>
      </div>
    </div>
  );
}

// Four-step progress bar for a booking (Requested, Accepted, Paid, Shift done).
export function StepProgress({ labels, current }) {
  return (
    <ol className="flex gap-1.5" aria-label="Booking progress">
      {labels.map((label, index) => {
        const done = index < current;
        return (
          <li key={label} className="flex flex-1 flex-col gap-1.5" aria-current={index === current - 1 ? 'step' : undefined}>
            <span className={cn('h-1.5 rounded-full', done ? 'bg-primary-ink' : 'bg-input')} />
            <span className={cn('text-[11px]', done ? 'font-semibold text-primary-ink' : 'font-medium text-muted-foreground')}>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Coloured status panel used for "Request sent", "Accepted", "Shift secured".
export function StatusPanel({ tone = 'success', title, children }) {
  const tones = {
    waiting: 'border-brand-accent/30 bg-brand-accent-light text-foreground',
    success: 'border-primary/30 bg-primary/10 text-foreground',
    done: 'border-transparent bg-primary-ink text-white',
  };
  return (
    <div className={cn('flex flex-col gap-1.5 rounded-2xl border p-4', tones[tone])}>
      <p className="text-[17px] font-bold">{title}</p>
      <div className={cn('text-sm leading-relaxed', tone === 'done' ? 'text-white/90' : 'text-foreground/80')}>
        {children}
      </div>
    </div>
  );
}

// Big on/off switch row used on the availability screen.
export function SwitchRow({ title, hint, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-foreground">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className="flex h-11 w-16 shrink-0 items-center justify-end"
      >
        <span className={cn('relative block h-[30px] w-[52px] rounded-full transition-colors', checked ? 'bg-primary-ink' : 'bg-input')}>
          <span
            className={cn(
              'absolute top-[3px] block size-6 rounded-full bg-white shadow transition-all',
              checked ? 'right-[3px]' : 'left-[3px]'
            )}
          />
        </span>
      </button>
    </div>
  );
}

// Row of pill choices (dates, radius, day/night). `dark` styles it for the header.
export function ChipRow({ options, value, onChange, label, dark = false }) {
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.key)}
            className={cn(
              'h-10 shrink-0 rounded-[10px] px-3.5 text-[13px] whitespace-nowrap transition-colors',
              active
                ? dark
                  ? 'bg-brand-green font-bold text-brand-primary'
                  : 'bg-foreground font-bold text-background'
                : dark
                  ? 'border border-white/20 bg-white/10 font-medium text-white/85'
                  : 'border border-input bg-card font-medium text-muted-foreground hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// Asks for the user's location (needed for distances). Shown until one is saved.
export function LocationCard({ title, body, saving, error, onUse, compact = false }) {
  return (
    <div className={cn('flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/10', compact ? 'p-3.5' : 'p-4')}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary-ink">
          <LocateFixed className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-foreground">{title}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-foreground/75">{body}</p>
        </div>
      </div>
      {error && <p className="text-[13px] text-destructive">{error}</p>}
      <button
        type="button"
        onClick={onUse}
        disabled={saving}
        className="h-12 rounded-xl bg-foreground text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {saving ? 'Finding you…' : 'Use my current location'}
      </button>
    </div>
  );
}

// A real professional from nearby_professionals: photo or initials, specialty,
// distance, licence, the all-in price for the facility and the Request action.
export function LiveProCard({ person, requestTo, freeLabel, hasOpenRequest = false }) {
  const rate = person.min_rate_naira;
  const licence = monthYear(person.licence_expires_at);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex items-center gap-3">
        <InitialsAvatar name={person.full_name} src={avatarUrl(person.avatar_path)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-foreground">{person.full_name}</p>
          <p className="truncate text-[13px] text-muted-foreground">
            {SPECIALTY_LABEL[person.specialty] ?? 'Professional'} · {person.years_experience} yrs
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] font-semibold text-foreground tabular-nums">{Number(person.distance_km).toFixed(1)} km</p>
          <p className="text-xs text-muted-foreground">away</p>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs font-medium text-primary-ink">
        <ShieldCheck className="size-4" aria-hidden="true" />
        {licence ? `Licence verified · valid to ${licence}` : 'Credentials verified by Locumii'}
      </p>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {rate ? (
              <>
                From <span className="font-mono tabular-nums">{formatNaira(calculateFacilityTotal(rate))}</span> all-in / 12h
              </>
            ) : (
              'You set the offer'
            )}
          </p>
          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            {person.free_for_shift ? <span className="font-semibold text-primary-ink">Free {freeLabel}</span> : <span>Not marked free {freeLabel}</span>}
            <span aria-hidden="true">·</span>
            {person.avg_rating ? (
              <span className="inline-flex items-center gap-0.5">
                <Star className="size-3 fill-current text-brand-accent" aria-hidden="true" />
                {Number(person.avg_rating).toFixed(1)}
              </span>
            ) : (
              <span>New</span>
            )}
            <span>({person.completed_shifts} shifts)</span>
          </p>
        </div>
        <Link
          to={requestTo}
          className={cn(
            'flex h-11 shrink-0 items-center justify-center rounded-xl px-5 text-sm font-semibold transition-opacity hover:opacity-90',
            hasOpenRequest ? 'border-[1.5px] border-foreground text-foreground' : 'bg-foreground text-background'
          )}
        >
          {hasOpenRequest ? 'View' : 'Request'}
        </Link>
      </div>
    </div>
  );
}

// Small status pill for a booking request.
// The professional sees the accepted state as waiting on the hospital, not as "pay now".
export function RequestStatusPill({ status, viewer = 'facility' }) {
  const styles = {
    new: ['New', 'border border-brand-accent/30 bg-brand-accent-light text-foreground'],
    requested: ['Waiting for answer', 'border border-brand-accent/30 bg-brand-accent-light text-foreground'],
    accepted: [
      viewer === 'professional' ? 'Accepted · awaiting payment' : 'Accepted · pay now',
      'bg-primary text-primary-foreground',
    ],
    paid: ['Secured', 'bg-primary-ink text-white'],
    declined: ['Declined', 'bg-muted text-muted-foreground'],
    cancelled: ['Cancelled', 'bg-muted text-muted-foreground'],
    expired: ['Expired', 'bg-muted text-muted-foreground'],
  };
  const [label, className] = styles[status] ?? [status, 'bg-muted text-muted-foreground'];
  return <span className={cn('shrink-0 rounded-lg px-2 py-1 text-xs font-semibold', className)}>{label}</span>;
}
