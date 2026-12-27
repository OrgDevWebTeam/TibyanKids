import { ContentList } from "@/features/content/components/content-list/list-page";

// The In review page: what the signed-in person sent, in four tabs, with the reviewer's note on rejected ones.

/** The content that waits for a review. */
export function Component() {
  return <ContentList scope="review" />;
}
