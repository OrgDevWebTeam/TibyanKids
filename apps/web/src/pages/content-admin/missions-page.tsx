import { ContentList } from "./content-page";

// The content admin's Missions page (tibyan v2, "content admin" · Missions, 432-165028,
// /admin/missions): the published missions, newest edit first, 8 at a time. The Content page's
// list, with Planet, Competency, Age band and Last edited as the filters, each mission's story under
// its title, and when it appears. A story mission's Edit opens its story.

export function Component() {
  return <ContentList scope="missions" />;
}
