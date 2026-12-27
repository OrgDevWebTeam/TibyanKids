// The task that comes with a story (Building a Story · Task). A child gets it by finishing the story,
// and it stays in the tasks for as long as the story is live on the Story planet: it has no last day,
// and goes when the story is taken down or deactivated. What the child already did stays.
import Content from "../../content/models/Content.js";
import { rootOf } from "../../content/services/finishedContent.js";

/** A story's task has no last day of its own. */
export const NO_LAST_DAY = new Date("9999-12-31T00:00:00.000Z");

/** The key that gives a story's task to a child only once, whatever version of the story they finish. */
export const storyKey = (storyRoot) => `story:${storyRoot}`;

/** The newest version of each of these stories that was ever published, by its root. */
export async function storiesOf(assignments, session = null) {
  const roots = assignments.map((item) => item.storyRoot).filter(Boolean);
  if (roots.length === 0) return new Map();
  const found = await Content.find({
    $or: [{ rootId: { $in: roots } }, { _id: { $in: roots } }],
    type: "story",
    status: { $in: ["published", "archived"] },
  })
    .select("rootId title arabic.title arabic.outcomes outcomes status hidden version")
    .sort({ version: 1 })
    .session(session)
    .lean();
  const stories = new Map();
  // The published version, or else the last one
  for (const story of found) {
    if (stories.get(rootOf(story))?.status !== "published") stories.set(rootOf(story), story);
  }
  return stories;
}

/** Whether the story this open task came with is not live any more. Any other task: never. */
export function storyIsOver(assignment, stories) {
  if (!assignment.storyRoot || assignment.completedAt) return false;
  const story = stories.get(String(assignment.storyRoot));
  return !story || story.status !== "published" || Boolean(story.hidden);
}

/** What the author says to the parents about the story, in both languages. */
export const notesOf = (story) =>
  (story?.outcomes ?? []).map((en, at) => ({ en, ar: story.arabic?.outcomes?.[at] || null }));
