import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DarkHeader, ProCard, RoleTabs, SampleNotice } from './parts';
import {
  ROLE_TABS,
  SAMPLE_AREA,
  SAMPLE_PROFESSIONALS,
  SAMPLE_RADIUS_KM,
  SAMPLE_WHEN,
} from './sampleData';

// Screen 1 (hospital): verified professionals who are free at the hospital's time and
// live nearby. Shows example profiles until the nearby search exists.
// `requestPath(id)` builds the link for a card's Request button; `postShiftPath` is
// the "Post a shift instead" link.
function NearbyScreen({ requestPath, postShiftPath }) {
  const [role, setRole] = useState('doctor');
  const group = SAMPLE_PROFESSIONALS[role];
  const tab = ROLE_TABS.find((item) => item.key === role);

  return (
    <div className="flex flex-col gap-3 pb-2">
      <DarkHeader
        aside="Verified facility"
        title={`Near you: ${SAMPLE_AREA}`}
        subtitle={`Example profiles · ${SAMPLE_RADIUS_KM} km radius`}
      >
        <RoleTabs tabs={ROLE_TABS} value={role} onChange={setRole} />
      </DarkHeader>

      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted-foreground">
          {SAMPLE_WHEN} · {SAMPLE_RADIUS_KM} km · rated 4+
        </span>
        <button type="button" className="h-11 text-[13px] font-semibold text-primary-ink">
          Edit filters
        </button>
      </div>

      <p className="text-[15px] font-semibold text-foreground">
        {group.count} {tab.plural} free {SAMPLE_WHEN} within {SAMPLE_RADIUS_KM} km
      </p>

      <SampleNotice />

      <div className="flex flex-col gap-2.5">
        {group.people.map((person) => (
          <ProCard key={person.id} person={person} whenLabel={SAMPLE_WHEN} requestTo={requestPath(person.id)} />
        ))}
      </div>

      <Link
        to={postShiftPath}
        className="mt-1 flex h-11 items-center justify-center rounded-xl border-[1.5px] border-foreground text-sm font-semibold text-foreground transition-colors hover:bg-muted"
      >
        Post a shift instead
      </Link>
    </div>
  );
}

export default NearbyScreen;
