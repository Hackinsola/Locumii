// True when `pathname` belongs to a nav tab: the tab's own page or anything under
// it, or one of the extra paths listed in the tab's `match`.
function underPath(pathname, base) {
  const trimmed = base.endsWith('/') ? base.slice(0, -1) : base;
  return pathname === trimmed || pathname.startsWith(`${trimmed}/`);
}

export function isTabActive(link, pathname) {
  if (underPath(pathname, link.to)) {
    return true;
  }
  return (link.match ?? []).some((base) => underPath(pathname, base));
}
