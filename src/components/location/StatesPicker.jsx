import { X } from 'lucide-react';
import { stateLabel } from '@/constants/options';
import StateSelect from './StateSelect';

// Pick one or more states: the chosen ones show as removable chips, and the
// dropdown underneath adds another. Used for a professional's preferred states.
function StatesPicker({ value = [], onChange, invalid = false }) {
  function add(state) {
    if (state && !value.includes(state)) {
      onChange([...value, state]);
    }
  }

  function remove(state) {
    onChange(value.filter((item) => item !== state));
  }

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((state) => (
            <span
              key={state}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
            >
              {stateLabel(state)}
              <button
                type="button"
                onClick={() => remove(state)}
                aria-label={`Remove ${stateLabel(state)}`}
                className="-mr-1 rounded-full p-0.5 hover:bg-primary-foreground/20"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      <StateSelect
        value=""
        onChange={add}
        exclude={value}
        placeholder={value.length === 0 ? 'Choose a state' : 'Add another state'}
        aria-invalid={invalid}
      />
    </div>
  );
}

export default StatesPicker;
