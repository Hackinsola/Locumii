import { Suspense, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  ClipboardList,
  MapPin,
  Compass,
  FileCheck,
  LayoutDashboard,
  LogOut,
  Sparkles,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import NotificationBell from '@/components/ui/NotificationBell';
import Logo from '@/components/layout/Logo';
import Sidebar from './Sidebar';
import BottomNav from './BottomNav';

// Nav links per role: four tabs each for professionals and facilities. `to` is the
// page the tab opens; `match` lists the other paths that belong to the tab, so the
// tab stays highlighted on its inner pages (a shift's detail, posting a job, the
// settings page). `icon` is used by the mobile bottom nav.
const LINKS_BY_ROLE = {
  professional: [
    {
      to: '/professional/dashboard',
      label: 'Work',
      icon: Compass,
      match: ['/professional/requests', '/professional/shifts', '/professional/availability'],
    },
    { to: '/professional/my-shifts', label: 'My jobs', icon: Briefcase, match: ['/professional/work-history'] },
    { to: '/professional/earnings', label: 'Earnings', icon: Wallet },
    { to: '/professional/profile', label: 'Me', icon: User, match: ['/professional/documents', '/settings'] },
  ],
  facility: [
    { to: '/facility/nearby', label: 'Find staff', icon: MapPin, match: ['/professionals/'] },
    {
      to: '/facility/dashboard',
      label: 'Jobs',
      icon: Briefcase,
      match: ['/facility/shifts', '/facility/post-shift'],
    },
    { to: '/facility/transactions', label: 'Payments', icon: Wallet },
    { to: '/facility/profile', label: 'Account', icon: Building2, match: ['/settings'] },
  ],
  admin: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/admin/credentials', label: 'Credentials', icon: FileCheck },
    { to: '/admin/facilities', label: 'Facilities', icon: Building2 },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/waitlist', label: 'Waitlist', icon: ClipboardList },
    { to: '/admin/referrals', label: 'Leads', icon: Sparkles },
  ],
};

// Where the header's account chip goes: the Me / Account tab, which holds Settings.
const ACCOUNT_PATH_BY_ROLE = {
  professional: '/professional/profile',
  facility: '/facility/profile',
  admin: '/settings',
};

// Page chunks to warm per role, shortly after sign-in. Tab pages are lazy-loaded
// (App.jsx), so without this the FIRST visit to each tab waits on a network fetch —
// which reads as a slow, choppy tab switch on mobile. Prefetching resolves the same
// chunk URLs Vite gave lazy(), so the later navigation hits the module cache.
const PREFETCH_BY_ROLE = {
  professional: [
    () => import('@/pages/professional/Dashboard'),
    () => import('@/pages/professional/MyShifts'),
    () => import('@/pages/professional/Earnings'),
    () => import('@/pages/professional/MyProfile'),
  ],
  facility: [
    () => import('@/pages/facility/Nearby'),
    () => import('@/pages/facility/Dashboard'),
    () => import('@/pages/facility/Transactions'),
    () => import('@/pages/facility/MyProfile'),
  ],
  admin: [
    () => import('@/pages/admin/Dashboard'),
    () => import('@/pages/admin/CredentialQueue'),
    () => import('@/pages/admin/FacilityQueue'),
    () => import('@/pages/admin/UserManager'),
  ],
};

// Shown inside the content area while a tab's chunk downloads — the header and
// bottom nav stay mounted, so switching tabs never blanks the whole screen.
function ContentFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div
        className="size-6 animate-spin rounded-full border-2 border-muted border-t-primary"
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}

// Layout route wrapping every authenticated page: renders the shared nav above the
// routed page. Auth + role gating still lives on each child route (ProtectedRoute),
// so this only adds chrome — and only once the user is signed in. Mounting
// useNotifications here gives the app its single realtime subscription.
function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isInitialized, isAuthenticated, role, email, logout } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();

  // Warm this role's tab chunks once things are idle (after the current page has
  // had its moment). Failures are ignored — the lazy() fetch remains the fallback.
  useEffect(() => {
    if (!isAuthenticated || !role) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      (PREFETCH_BY_ROLE[role] ?? []).forEach((load) => {
        load().catch(() => {});
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, role]);

  if (!isInitialized) {
    return null;
  }

  // Signed out: render the routed child (its ProtectedRoute redirects to login).
  // No chrome until authenticated.
  if (!isAuthenticated) {
    return <Outlet />;
  }

  // Onboarding is a focused one-time flow: no nav chrome. The tabs all lead to
  // pages that assume a completed profile, and the fixed mobile tab bar would
  // cover the flow's own sticky bottom CTA.
  if (location.pathname.endsWith('/onboarding')) {
    return <Outlet />;
  }

  async function handleSignOut() {
    const { error } = await logout();
    if (!error) {
      navigate('/auth/login');
    }
  }

  async function handleNotificationClick(notification) {
    await markAsRead(notification.id);
    if (notification.link) {
      navigate(notification.link);
    }
  }

  const links = LINKS_BY_ROLE[role] ?? [];
  const displayName = email ? email.split('@')[0] : 'Account';
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-background">

      <Sidebar links={links} roleLabel={role} onSignOut={handleSignOut} />

      {/* Main column — offset for the fixed sidebar on desktop. */}
      <div className="md:pl-64">
        {/* Solid background on purpose: backdrop-blur on a sticky header re-blurs
            the page on every scroll frame and makes mobile scrolling choppy. */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-border bg-background px-4 sm:px-6 lg:px-8">
          {/* Logo shows on mobile where the sidebar is hidden. */}
          <NavLink to="/" className="md:hidden" aria-label="Locumii home">
            <Logo />
          </NavLink>
          <div className="hidden md:block" />
          <div className="flex items-center gap-3">
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              onItemClick={handleNotificationClick}
              onMarkAllRead={markAllAsRead}
            />
            <NavLink
              to={ACCOUNT_PATH_BY_ROLE[role] ?? '/settings'}
              aria-label="Your account"
              className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 transition-colors hover:bg-muted sm:border sm:border-border sm:pr-3"
            >
              <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary-ink">
                {initials}
              </span>
              <div className="hidden flex-col leading-tight sm:flex">
                <span className="max-w-[10rem] truncate text-xs font-medium capitalize text-foreground">
                  {displayName}
                </span>
                <span className="text-[10px] capitalize text-muted-foreground">{role}</span>
              </div>
            </NavLink>
            {/* Sign out — mobile only (the desktop sidebar carries its own). */}
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
            >
              <LogOut className="size-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Extra bottom padding on mobile so the fixed bottom nav never covers content.
            The Suspense boundary here (not around the whole router) keeps the header
            and tab bar mounted while a page chunk loads. */}
        <div className="pb-16 md:pb-0">
          <Suspense fallback={<ContentFallback />}>
            <Outlet />
          </Suspense>
        </div>
      </div>

      <BottomNav links={links} />
    </div>
  );
}

export default AppLayout;
