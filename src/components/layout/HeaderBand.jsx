import { cn } from '@/lib/utils';

// The dark header band from the Locumii screens design (Dec 2026): brand line,
// a bold title, one supporting line, and optional children (tabs, actions). Fixed
// matte black in both themes so the green accents read the same everywhere.
// The band always uses the dark theme tokens (class "dark"), so buttons and
// inputs placed inside it read correctly in both light and dark mode.
function HeaderBand({ eyebrow = 'Locumii', aside, title, subtitle, actions, className, children }) {
  return (
    <div className={cn('dark flex flex-col gap-3 rounded-2xl bg-brand-primary px-5 pt-5 pb-4 text-white', className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-lg font-bold text-brand-green">{eyebrow}</span>
        {aside && <span className="text-xs text-white/70">{aside}</span>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl leading-tight font-bold sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-white/70">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export default HeaderBand;
