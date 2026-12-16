// About how many minutes a child learned in a week, for the weekly report (FR-PAR-002). The app does
// not follow the child with a timer: this is worked out from what is saved anyway, so it is an
// estimate, and the screen says "about".
import ArabicAttempt from "../Models/ArabicAttempt.js";
import Assessment from "../Models/Assessment.js";
import Competency from "../Models/Competency.js";
import Content from "../Models/Content.js";
import ParentObservation from "../Models/ParentObservation.js";
import Progress from "../Models/Progress.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import TaskAssignment from "../Models/TaskAssignment.js";
import { OBSERVATION_RESULT } from "../tasks/familyLoopRules.js";
import { TIME_RULES, learningTimeView } from "./learningTimeRules.js";
import { weekRange } from "./weeks.js";

const MINUTE_MS = 60 * 1000;

/** The learning time of one saved weekly report, in the time zone it was made in. */
export async function getLearningTime({ childId, familyId, from, timeZone }) {
  const range = weekRange(from, timeZone);
  const when = { $gte: range.from, $lt: range.to };
  const mine = { childId, familyId };

  const [recitations, arabic, finished, observations, placements] = await Promise.all([
    // Also the ones the teacher could not hear: the child did spend that time
    QuranAttempt.find({ ...mine, createdAt: when })
      .select("createdAt")
      .lean(),
    ArabicAttempt.find({ ...mine, createdAt: when })
      .select("createdAt")
      .lean(),
    Progress.find({ ...mine, status: "completed", completedAt: when })
      .select("contentId completedAt")
      .lean(),
    // A family task counts when the parent saw it. "Not observed" closes the task too, without it.
    ParentObservation.find({
      ...mine,
      status: { $in: Object.keys(OBSERVATION_RESULT) },
      createdAt: when,
    })
      .select("assignmentId createdAt")
      .lean(),
    Assessment.find({ ...mine, status: "completed", completedAt: when })
      .select("startedAt completedAt")
      .lean(),
  ]);

  const tasks = await TaskAssignment.find({
    ...mine,
    _id: { $in: observations.map((item) => item.assignmentId) },
  })
    .select("taskId")
    .lean();
  const taskOf = new Map(tasks.map((item) => [String(item._id), item.taskId]));

  const done = [
    ...finished.map((item) => ({ contentId: item.contentId, at: item.completedAt })),
    ...observations.map((item) => ({
      contentId: taskOf.get(String(item.assignmentId)),
      at: item.createdAt,
    })),
  ];
  const details = await contentDetails(done.map((item) => item.contentId));

  return learningTimeView({
    from,
    timeZone,
    steps: [...recitations, ...arabic].map((item) => item.createdAt),
    activities: [
      ...done.map(({ contentId, at }) => ({
        at,
        minutes: details.get(String(contentId))?.estimatedMinutes ?? 0,
      })),
      ...placements.map(({ startedAt, completedAt }) => ({
        at: completedAt,
        minutes: Math.min(
          TIME_RULES.MAX_PLACEMENT_MINUTES,
          Math.max(TIME_RULES.FIRST_STEP_MINUTES, (completedAt - startedAt) / MINUTE_MS),
        ),
      })),
    ],
  });
}

/** The length and subject of these contents, as a Map by id. */
export async function contentDetails(ids, { includeCompetencies = false } = {}) {
  if (ids.length === 0) return new Map();
  const query = Content.find({ _id: { $in: ids } }).select("estimatedMinutes domain");
  if (includeCompetencies) {
    // Populate all recommendations together, without loading skills for learning-time calculations.
    query.select("competencies").populate({
      path: "competencies",
      model: Competency,
      match: { active: true },
      select: "code name",
    });
  }
  const contents = await query.lean();
  return new Map(contents.map((content) => [String(content._id), content]));
}
