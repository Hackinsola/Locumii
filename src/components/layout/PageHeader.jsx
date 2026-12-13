import HeaderBand from '@/components/layout/HeaderBand';

// Standard page header: the dark Locumii band with a bold title, an optional
// subtitle and optional actions (buttons) on the right.
function PageHeader({ title, subtitle, actions, aside }) {
  return <HeaderBand title={title} subtitle={subtitle} actions={actions} aside={aside} />;
}

export default PageHeader;
