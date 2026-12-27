import { ContentList } from "@/features/content/components/content-list/list-page";

// The content admin's In review page (tibyan v2, "content admin" · In review, 434-166809,
// /admin/in-review): everything the signed-in person sent to the Review admin, newest first, 8 at
// a time, in four tabs with their counts. Rejected items show the reviewer's note and Edit and
// resend (docs/contracts/content-in-review.md).

/** The content that waits for a review. */
export function Component() {
  return <ContentList scope="review" />;
}
