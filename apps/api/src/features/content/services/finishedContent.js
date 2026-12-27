// Which content a child has finished, by lineage: an older edition counts for the newer one too.
import Content from "../models/Content.js";
import Progress from "../../progress/models/Progress.js";

/** The id all versions of the content share. */
export const rootOf = (content) => String(content.rootId ?? content._id);

/** The roots of everything this child completed. */
export async function finishedRoots({ childId, familyId }) {
  const ids = await Progress.distinct("contentId", { childId, familyId, status: "completed" });
  const finished = await Content.find({ _id: { $in: ids } })
    .select("rootId")
    .lean();
  return new Set(finished.map(rootOf));
}
