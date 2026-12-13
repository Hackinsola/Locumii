import { Link } from 'react-router-dom';
import { Check, ChevronRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

// "Finish setting up" card on a new account's home screen. Each item is
// { label, done, to?, hint?, optional? }. Items that are not done and have a
// `to` link straight to the page that finishes them.
function SetupChecklist({ title = 'Finish setting up', subtitle, items }) {
  const required = items.filter((item) => !item.optional);
  const doneCount = required.filter((item) => item.done).length;

  return (
    <Card className="border-primary/30">
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-base font-bold text-foreground">{title}</p>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary-ink">
            {doneCount} of {required.length}
          </span>
        </div>
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => {
            const content = (
              <>
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full border',
                    item.done
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border text-transparent'
                  )}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      'text-sm font-medium',
                      item.done ? 'text-muted-foreground line-through' : 'text-foreground'
                    )}
                  >
                    {item.label}
                    {item.optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
                  </span>
                  {item.hint && !item.done && <span className="text-xs text-muted-foreground">{item.hint}</span>}
                </span>
                {item.to && !item.done && (
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
              </>
            );
            return (
              <li key={item.label}>
                {item.to && !item.done ? (
                  <Link to={item.to} className="flex items-center gap-3 py-2.5 hover:opacity-80">
                    {content}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-2.5">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export default SetupChecklist;
