import { cn } from '@/lib/utils';

// Itemised money breakdown (shift rate, Locumii fee, total). Dumb component: the
// caller passes already-formatted amounts. `rows` are the line items; `total` is
// the bold last line. `tone="tinted"` sits on a soft green panel (forms, detail
// pages); `tone="plain"` is borderless for use inside dialogs and cards.
function FeeBreakdown({ rows, total, note, tone = 'tinted', className }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl',
        tone === 'tinted' && 'border border-primary/25 bg-primary/10 px-4 py-3',
        tone === 'plain' && 'border border-border bg-muted/50 px-4 py-3',
        className
      )}
    >
      <dl className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="font-mono font-medium text-foreground tabular-nums">{row.value}</dd>
          </div>
        ))}
        {total && (
          <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-foreground/10 pt-2">
            <dt className="text-sm font-semibold text-foreground">{total.label}</dt>
            <dd className="font-mono text-lg font-bold text-foreground tabular-nums">{total.value}</dd>
          </div>
        )}
      </dl>
      {note && <p className="text-xs leading-snug text-muted-foreground">{note}</p>}
    </div>
  );
}

export default FeeBreakdown;
