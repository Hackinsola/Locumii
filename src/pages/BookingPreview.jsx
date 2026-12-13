import { Navigate, useSearchParams } from 'react-router-dom';
import NearbyScreen from '@/features/booking/NearbyScreen';
import PostShiftScreen from '@/features/booking/PostShiftScreen';
import RequestScreen from '@/features/booking/RequestScreen';
import ProAvailabilityScreen from '@/features/booking/ProAvailabilityScreen';
import ProRequestsScreen from '@/features/booking/ProRequestsScreen';
import { findSampleProfessional, SAMPLE_PROFESSIONALS } from '@/features/booking/sampleData';
import { cn } from '@/lib/utils';

// Review page for the availability-first booking screens, with example data and no
// sign-in. Only served on preview hosts (Vercel previews, localhost): on the live
// domain it sends visitors home, so example profiles never reach real users.
const LIVE_HOSTS = ['locumii.com', 'www.locumii.com'];

const SCREENS = [
  { key: 'nearby', group: 'Hospital', label: 'Nearby' },
  { key: 'post', group: 'Hospital', label: 'Post a shift' },
  { key: 'request', group: 'Hospital', label: 'Request and pay' },
  { key: 'availability', group: 'Professional', label: 'Availability' },
  { key: 'requests', group: 'Professional', label: 'Requests' },
];

const BASE = '/preview/booking';

function BookingPreview() {
  const [params] = useSearchParams();

  if (LIVE_HOSTS.includes(window.location.hostname)) {
    return <Navigate to="/" replace />;
  }

  const screen = SCREENS.some((item) => item.key === params.get('s')) ? params.get('s') : 'nearby';
  const person = findSampleProfessional(params.get('p')) ?? SAMPLE_PROFESSIONALS.nurse.people[0];
  const requestPath = (id) => `${BASE}?s=request&p=${id}`;

  return (
    <div className="min-h-screen bg-muted/60">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[440px] flex-col gap-2 px-4 py-3">
          <p className="text-xs text-muted-foreground">
            Locumii booking screens · preview with example data, nothing is saved or charged
          </p>
          <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Screens">
            {SCREENS.map((item) => (
              <a
                key={item.key}
                href={`${BASE}?s=${item.key}`}
                aria-current={item.key === screen ? 'page' : undefined}
                className={cn(
                  'flex h-11 shrink-0 flex-col justify-center rounded-xl px-3 text-left leading-tight transition-colors',
                  item.key === screen ? 'bg-foreground text-background' : 'border border-border bg-card text-foreground hover:bg-muted'
                )}
              >
                <span className={cn('text-[10px]', item.key === screen ? 'text-background/70' : 'text-muted-foreground')}>
                  {item.group}
                </span>
                <span className="text-[13px] font-semibold">{item.label}</span>
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[440px] px-4 py-4">
        {screen === 'nearby' && <NearbyScreen requestPath={requestPath} postShiftPath={`${BASE}?s=post`} />}
        {screen === 'post' && <PostShiftScreen backPath={`${BASE}?s=nearby`} invitePath={requestPath(person.id)} />}
        {screen === 'request' && <RequestScreen key={person.id} person={person} backPath={`${BASE}?s=nearby`} />}
        {screen === 'availability' && <ProAvailabilityScreen />}
        {screen === 'requests' && <ProRequestsScreen />}
      </main>
    </div>
  );
}

export default BookingPreview;
