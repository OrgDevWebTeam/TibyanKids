import { ContentList } from "@/features/content/components/content-list/list-page";

// The Drafts page: what the signed-in person saved and hasn't sent to review yet, newest edit first.

/** The drafts. */
export function Component() {
  return <ContentList scope="drafts" />;
}
