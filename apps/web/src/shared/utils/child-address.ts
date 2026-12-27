// The chosen child is in the address (`?child=<id>`), so a reload and Back keep it. Never a name or an age.

/** The address's name for the chosen child. */
export const CHILD_PARAM = "child";

/** A dashboard page on one child, such as `/en/dashboard/weekly?child=<id>`; "" is the home. */
export function childPage(locale: string, page: string, childId: string): string {
  const path = page ? `/${locale}/dashboard/${page}` : `/${locale}/dashboard`;
  return `${path}?${new URLSearchParams({ [CHILD_PARAM]: childId }).toString()}`;
}

/** The address's search without the chosen child. */
function searchWithoutChild(url: URL): string {
  const params = new URLSearchParams(url.search);
  params.delete(CHILD_PARAM);
  return params.toString();
}

/** True when two addresses differ only in the chosen child (or one of them names none). */
export function onlyChildChanged(current: URL, next: URL): boolean {
  return current.search !== next.search && searchWithoutChild(current) === searchWithoutChild(next);
}
