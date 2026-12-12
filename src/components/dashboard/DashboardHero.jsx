import HeaderBand from '@/components/layout/HeaderBand';

// Welcome band at the top of a dashboard, in the dark Locumii header style: a role
// badge on the right, heading + subtitle, and an optional action node.
function DashboardHero({ badge, title, subtitle, action, className }) {
  return (
    <HeaderBand
      aside={badge ? <span className="capitalize">{badge}</span> : undefined}
      title={title}
      subtitle={subtitle}
      actions={action}
      className={className}
    />
  );
}

export default DashboardHero;
