import { ContentList } from "@/features/content/components/content-list/list-page";

// The content admin's Drafts page (tibyan v2, "content admin" · 13 · Drafts, 434-165388,
// /admin/drafts): what the signed-in person saved and hasn't sent to review yet, newest edit first,
// 8 at a time. The Content page's list with Content type and Last edited as the filters, Continue
// editing, and "Delete this draft?" (docs/contracts/content-drafts.md).

/** The drafts. */
export function Component() {
  return <ContentList scope="drafts" />;
}
