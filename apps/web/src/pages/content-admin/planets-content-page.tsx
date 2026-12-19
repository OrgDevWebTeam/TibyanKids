import { ContentList } from "./content-page";

// The content admin's Planets Content page (tibyan v2, "content admin" · Planets Content, 432-164337,
// /admin/planets-content): the published Faith and Manners lessons, newest edit first, 8 at a time.
// The Content page's list, with Age band, Planet, Level and Last edited as the filters.

export function Component() {
  return <ContentList scope="planets" />;
}
