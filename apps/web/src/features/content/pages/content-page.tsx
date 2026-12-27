import { ContentList } from "@/features/content/components/content-list/list-page";

// The Content page: what the team sent, with its status. The filters live in the address, so a link keeps them.

/** All the content. */
export function Component() {
  return <ContentList scope="all" />;
}
