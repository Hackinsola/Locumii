import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import InitialsAvatar from '@/components/ui/InitialsAvatar';
import { formatNaira, calculateFacilityTotal } from '@/utils/money';
import { cn } from '@/lib/utils';

// Shared pieces of the availability-first booking screens. Sizes follow the design:
// 44px+ touch targets, 14–16px cards, the dark header band for screen titles.

// Dark band at the top of a booking screen: brand line, title, one supporting line,
// and optional children (e.g. role tabs) underneath.
export function DarkHeader({ eyebrow = 'Locumii', aside, title, subtitle, children }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-foreground px-5 pt-5 pb-4 text-background">
      <div className="flex items-center justify-between gap-3">
        <span className="text-lg font-bold text-primary">{eyebrow}</span>
        {aside && <span className="text-xs text-background/70">{aside}</span>}
      </div>
      <div>
        <h1 className="text-xl leading-tight font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-background/70">{subtitle}</p>}
      </div>
      {children}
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
                ? 'bg-primary font-bold text-foreground'
                : 'border border-background/20 bg-background/10 font-medium text-background/85 hover:bg-background/15'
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
