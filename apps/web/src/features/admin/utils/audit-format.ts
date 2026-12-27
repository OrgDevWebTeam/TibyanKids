// Pure helpers for the audit log page (FE-14): the page numbers and the short ids it shows.

/** The pagination's buttons: the first pages, the current one, and the last, with gaps between. */
export function pageList(current: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const shown = new Set([1, 2, 3, current - 1, current, current + 1, pages]);
  const list: (number | "gap")[] = [];
  let last = 0;
  for (const page of [...shown]
    .filter((page) => page >= 1 && page <= pages)
    .sort((a, b) => a - b)) {
    if (page - last > 1) list.push("gap");
    list.push(page);
    last = page;
  }
  return list;
}

/** The API sends ids only: their last six characters are enough to tell rows apart. */
export function shortId(id: string): string {
  return id.length > 6 ? `…${id.slice(-6)}` : id;
}

/** "Showing 21–40 of 1,204": the first and last row of a page. */
export function pageRange(page: number, size: number, total: number): { from: number; to: number } {
  if (total === 0) return { from: 0, to: 0 };
  return { from: (page - 1) * size + 1, to: Math.min(page * size, total) };
}
