import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Clock, MapPin, Plus, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import SectionLabel from '@/components/ui/SectionLabel';
import EmptyState from '@/components/ui/EmptyState';
import NoticeBanner from '@/components/dashboard/NoticeBanner';
import RatingPromptBanner from '@/components/ratings/RatingPromptBanner';
import FacilityShiftCard from '@/components/shifts/FacilityShiftCard';
import Reveal from '@/components/layout/Reveal';
import PageContainer from '@/components/layout/PageContainer';
import HeaderBand from '@/components/layout/HeaderBand';
import StatTile from '@/components/ui/StatTile';
import { useFacilityDashboard } from '@/hooks/useDashboard';
import { usePendingRatings } from '@/hooks/useRatings';
import { formatNairaCompact } from '@/utils/money';

function Dashboard() {
  const navigate = useNavigate();
  const { stats, shiftsNeedingAction, recentShifts, profile, loading } = useFacilityDashboard();
  const { pending, refetch: refetchPending } = usePendingRatings();

  // No facility profile row yet → onboard first.
  useEffect(() => {
    if (!loading && !profile) {
      navigate('/facility/onboarding', { replace: true });
    }
  }, [loading, profile, navigate]);

  return (
    <PageContainer>
      <HeaderBand
        aside="Welcome back"
        title={profile?.facility_name ?? 'Your clinic'}
        subtitle="Find someone nearby now, or post a shift for later."
        actions={
          <>
            <Button
              size="sm"
              className="bg-brand-green text-brand-primary hover:bg-brand-green/90"
              onClick={() => navigate('/facility/nearby')}
            >
              <MapPin className="size-4" aria-hidden="true" />
              Find nearby
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
              onClick={() => navigate('/facility/post-shift')}
            >
              <Plus className="size-4" aria-hidden="true" />
              Post a shift
            </Button>
          </>
        }
      />

      {pending.length > 0 && <RatingPromptBanner pending={pending} onRefetch={refetchPending} />}

      {profile && !profile.is_verified && (
        <NoticeBanner>Your clinic is under review. You can still post jobs.</NoticeBanner>
      )}

      {/* Stat tiles */}
      <Card>
        <CardContent className="grid grid-cols-4 divide-x divide-border">
          <StatTile icon={Briefcase} value={stats.openShifts} label="Open jobs" />
          <StatTile icon={Users} value={shiftsNeedingAction.length} label="Pending" />
          <StatTile icon={Clock} value={stats.filledShifts} label="Filled" />
          <StatTile icon={Wallet} value={formatNairaCompact(stats.totalSpentKobo)} label="Spent" accent />
        </CardContent>
      </Card>

      {/* Needs your attention */}
      {shiftsNeedingAction.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionLabel>Needs your attention</SectionLabel>
          {shiftsNeedingAction.map((shift) => (
            <FacilityShiftCard
              key={shift.id}
              shift={shift}
              footer={
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-brand-accent">
                    {shift.pendingBids} pending application{shift.pendingBids === 1 ? '' : 's'}
                  </span>
                  <Button size="sm" onClick={() => navigate(`/facility/shifts/${shift.id}/bids`)}>
                    Review
                  </Button>
                </div>
              }
            />
          ))}
        </div>
      )}

      {/* Active jobs */}
      <div className="flex flex-col gap-2">
        <SectionLabel>Active jobs</SectionLabel>
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!loading && recentShifts.length === 0 && (
          <EmptyState icon={Briefcase}>No jobs yet. Post your first locum job to get started.</EmptyState>
        )}
        {recentShifts.map((shift, index) => (
          <Reveal key={shift.id} delay={Math.min(index * 60, 240)}>
            <button
              type="button"
              onClick={() => navigate(`/facility/shifts/${shift.id}/bids`)}
              className="block w-full text-left"
            >
              <FacilityShiftCard shift={shift} />
            </button>
          </Reveal>
        ))}
      </div>

      {/* Need someone now CTA */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="flex flex-col gap-2">
          <h3 className="text-base font-bold text-foreground">Need someone today?</h3>
          <p className="text-sm text-muted-foreground">
            See verified doctors and nurses near you who are free, and send one a request.
          </p>
          <Button className="mt-1 w-full" onClick={() => navigate('/facility/nearby')}>
            <MapPin className="size-4" aria-hidden="true" />
            See who is nearby
          </Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}

export default Dashboard;
