import { NIGERIA_STATES, stateLabel } from '@/constants/options';
import { cn } from '@/lib/utils';

// A native dropdown of Nigeria's 36 states and the FCT. Native on purpose: on a
// phone it opens the system picker, which is the fastest way through 37 names.
function StateSelect({ value, onChange, placeholder = 'Choose a state', exclude = [], className, ...props }) {
  return (
    <select
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        'h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm',
        !value && 'text-muted-foreground',
        className
      )}
      {...props}
    >
      <option value="">{placeholder}</option>
      {NIGERIA_STATES.filter((state) => !exclude.includes(state)).map((state) => (
        <option key={state} value={state}>
          {stateLabel(state)}
        </option>
      ))}
    </select>
  );
}

export default StateSelect;
