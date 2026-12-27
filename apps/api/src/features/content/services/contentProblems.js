// Everything that stops a piece of content from going to review, or from being published. Pure
// functions with no database: a new rule is one more entry in RULES.
import { alwaysNeedsReview } from "./reviewRules.js";
import {
  hasOutcomes,
  isPlanetLesson,
  isPlanetStory,
  PLANET_RULES,
  storyVideoMissing,
} from "./planetLessons.js";
import { isScheduled } from "../../tasks/services/missionSchedule.js";

const needsApproval = (content) =>
  (content.reviewRequired || alwaysNeedsReview(content)) &&
  !(content.reviewedBy && content.approvedAt);

// `code` is for the app, which shows its own text in Arabic or English. `field` is what to fix, or
// null when the content itself is fine. `stops` is which steps the problem stops.
const RULES = [
  {
    code: "competency_missing",
    field: "competencies",
    message: "Add at least one competency",
    stops: ["submit", "publish"],
    // A mission's competencies are its pillars (Ola's Add content: Arabic, Quran, Faith, Manners)
    // and so are a planet lesson's (its planet) and a story's (the Story planet, or its outcomes')
    found: (content) =>
      content.type !== "task" &&
      !isPlanetLesson(content) &&
      !isPlanetStory(content) &&
      !hasOutcomes(content) &&
      !content.competencies?.length,
  },
  // A mission is read aloud in both languages, on its days or as a starter (Add content)
  ...[
    ["task_text_missing", "taskText", "Add what the child should do", (c) => !c.taskText],
    ["arabic_title_missing", "arabic.title", "Add the Arabic title", (c) => !c.arabic?.title],
    [
      "arabic_task_text_missing",
      "arabic.taskText",
      "Add what the child should do in Arabic",
      (c) => !c.arabic?.taskText,
    ],
    ["task_date_missing", "taskDate", "Choose at least one day", (c) => !isScheduled(c)],
  ].map(([code, field, message, missing]) => ({
    code,
    field,
    message,
    // A story's mission has no day: it is given after the story (storySubmission.js)
    stops: code === "task_date_missing" ? ["submit"] : ["submit", "publish"],
    found: (content) => content.type === "task" && missing(content),
  })),
  // A planet lesson, in both languages, with its Faith or Manners card (Add content)
  ...PLANET_RULES.map(([code, field, message, missing]) => ({
    code,
    field,
    message,
    stops: ["submit", "publish"],
    found: (content) => isPlanetLesson(content) && Boolean(missing(content)),
  })),
  // Children open only the stories of their level (src/features/progress/services/childLevel.js)
  {
    code: "level_missing",
    field: "level",
    message: "Choose the story's level",
    stops: ["submit", "publish"],
    found: (content) =>
      content.type === "story" && content.domain === "future_skills" && !content.level,
  },
  // The child watches a Future skills story, so it has nothing to open without its video
  {
    code: "video_missing",
    field: "material",
    message: "Add the story's video",
    stops: ["submit", "publish"],
    found: storyVideoMissing,
  },
  {
    code: "approval_missing",
    field: null,
    message: "A reviewer must approve it first",
    stops: ["publish"],
    found: needsApproval,
  },
];

/**
 * All the problems at once, so the author can fix them in one go. An empty list means it can go on.
 *
 * @param {object} content
 * @param {"submit"|"publish"} step
 * @returns {{ code: string, field: string|null, message: string }[]}
 */
export function contentProblems(content, step) {
  return RULES.filter((rule) => rule.stops.includes(step) && rule.found(content)).map(
    ({ code, field, message }) => ({ code, field, message }),
  );
}
