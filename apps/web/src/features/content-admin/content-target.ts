import { type ContentRow, PLANET_KINDS, kindOf } from "./content-list";

// The page a content admin's list opens an item in.

/** The page under /admin, and the id it gets in the link's state. */
export type Target = { page: string; id: string };

const inAddContent = (row: ContentRow) => {
  const kind = kindOf(row);
  return kind === "task" || kind === "family" || kind === "faith" || kind === "manners"
    ? { page: "content/new", id: row.id }
    : null;
};

/** The form a draft was made in, filled in: Building a Story or Add content. */
export function formOf(row: ContentRow): Target | null {
  const storyId = row.type === "story" ? row.id : row.story?.id;
  return storyId ? { page: "building-a-story", id: storyId } : inAddContent(row);
}

/** The editor of published content: the Content editor, Edit planet content or Edit task. */
function editorOf(row: ContentRow): Target | null {
  const storyId = row.type === "story" ? row.id : row.story?.id;
  const kind = kindOf(row);
  if (storyId) return { page: "content/edit", id: storyId };
  if (row.type === "lesson" && PLANET_KINDS.some((item) => item === kind)) {
    return { page: "planets-content/edit", id: row.id };
  }
  return row.type === "task" ? { page: "tasks/edit", id: row.id } : null;
}

/**
 * Content that is not published, in its form: a story, with its tasks, in Building a Story; a task of
 * its own (or of a story already published), Faith or Manners in Add content.
 */
export function fixOf(row: ContentRow): Target | null {
  if (row.type === "story") return { page: "building-a-story", id: row.id };
  const { story } = row;
  if (story?.status && !["published", "archived"].includes(story.status)) {
    return { page: "building-a-story", id: story.id };
  }
  return inAddContent(row);
}

/** What opens an item: its form until it is published, then its editor, which makes a new version. */
export const openOf = (row: ContentRow): Target | null =>
  row.status === "published" ? editorOf(row) : fixOf(row);
