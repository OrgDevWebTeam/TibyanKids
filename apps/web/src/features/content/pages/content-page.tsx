import { ContentList } from "@/features/content/components/content-list/list-page";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard, /admin/content):
// what the team sent, with its status (Published, Pending, Declined), newest edit first, 8 at a time.
// Search by title or code, six filters, and Edit on each row. Phones get cards and a filter sheet ("17 · Admin filter states"). The
// filters live in the address, so a reload or a shared link keeps them.

/** All the content. */
export function Component() {
  return <ContentList scope="all" />;
}
