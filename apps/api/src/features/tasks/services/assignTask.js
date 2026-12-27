import Child from "../../children/models/Child.js";
import Competency from "../../progress/models/Competency.js";
import Content from "../../content/models/Content.js";
import GrowthState from "../../progress/models/GrowthState.js";
import TaskAssignment from "../models/TaskAssignment.js";
import StoryTask from "../models/StoryTask.js";
import {
  FAMILY_LOOP_RULES,
  PLANET_TASK_DOMAINS,
  competencyStatusFromGrowth,
} from "./familyLoopRules.js";
import { eligibleForChild, forAge } from "./contentLinking.js";
import { selectTask, toTaskInput } from "./selectTask.js";
import { UNSCHEDULED } from "./missionSchedule.js";
import { NO_LAST_DAY, storyKey } from "./storyTasks.js";

const RECENT_TASKS_LOOKED_AT = 20;

// The reason written on a task that a story's package linked, instead of a rule's choice
export const STORY_LINK_REASON = "RULE_STORY_LINK";

// The mission a Faith or Manners lesson ends with, given once however often the lesson is published
const LESSON_MISSION_REASON = "RULE_LESSON_MISSION";
export const LESSON_MISSION = "lesson";

const inSession = (query, session) => (session ? query.session(session) : query);

// A child never has more open tasks than the rules allow. Planned tasks and stories' tasks are not
// counted: the content admin chose them.
async function hasRoomForAnotherTask(child, session) {
  const open = await inSession(
    TaskAssignment.countDocuments({
      childId: child._id,
      scheduleKey: { $exists: false },
      completedAt: null,
      expiresAt: { $gt: new Date() },
    }),
    session,
  );
  return open < FAMILY_LOOP_RULES.MAX_PENDING_ASSIGNMENTS;
}

/**
 * Gives the child a new task, chosen by selectTask. Returns the assignment, or null when
 * there is nothing to give: too many open tasks, no suitable published task, or this
 * source (a completed lesson) already led to one. With `domain`, only a task of that domain.
 */
export async function assignTask(child, { sourceProgressId, domain, session } = {}) {
  if (!child.ageBand) return null;

  if (!(await hasRoomForAnotherTask(child, session))) return null;

  // A story's own task comes only with its story
  const ofStories = await inSession(StoryTask.distinct("taskId", { status: "published" }), session);
  const tasks = await inSession(
    Content.find({
      _id: { $nin: ofStories },
      type: "task",
      status: "published",
      hidden: { $ne: true },
      ...forAge(child.ageBand),
      ...UNSCHEDULED,
    }).lean(),
    session,
  );
  if (tasks.length === 0) return null;

  // Competency ids to codes, and the child's status for each code
  const competencyIds = [...new Set(tasks.flatMap((m) => m.competencies.map(String)))];
  const competencies = await inSession(
    Competency.find({ _id: { $in: competencyIds } })
      .select("code")
      .lean(),
    session,
  );
  const codeById = new Map(competencies.map((c) => [String(c._id), c.code]));

  const states = await inSession(
    GrowthState.find({ childId: child._id, competencyId: { $in: competencyIds } }).lean(),
    session,
  );
  const competencyStatus = {};
  for (const state of states) {
    const code = codeById.get(String(state.competencyId));
    if (code) competencyStatus[code] = competencyStatusFromGrowth(state);
  }

  const recent = await inSession(
    TaskAssignment.find({ childId: child._id })
      .sort({ assignedAt: -1 })
      .limit(RECENT_TASKS_LOOKED_AT)
      .select("taskId")
      .lean(),
    session,
  );

  const choice = selectTask({
    ageBand: child.ageBand,
    levels: { quran: child.quranLevel, arabic: child.arabicLevel },
    competencyStatus,
    tasks: tasks.map((m) => toTaskInput(m, codeById)),
    recentTaskIds: recent.map((r) => String(r.taskId)),
    domain,
  });
  if (!choice.contentId) return null;

  try {
    const [assignment] = await TaskAssignment.create(
      [
        {
          familyId: child.familyId,
          childId: child._id,
          taskId: choice.contentId,
          sourceProgressId,
          reasonRule: choice.reasonRule,
        },
      ],
      { session },
    );
    return assignment;
  } catch (error) {
    if (error.code === 11000) return null; // this source already led to a task
    throw error;
  }
}

/**
 * The task that a published package links to a story (FR-FAM-001, FR-STORY-001). Returns the
 * assignment, or null when the link cannot be used: a task that does not suit the child, or one the child already has from this story. The caller then lets the rules choose
 * a task instead. The author chose it, so the limit of open tasks does not keep it away, and it stays
 * for as long as the story is live (storyTasks.js).
 */
async function assignLinkedTask(child, story, link, { sourceProgressId, session }) {
  const task = await inSession(Content.findById(link.taskId).lean(), session);
  if (task?.type !== "task") return null;
  if (!eligibleForChild(task, child) || !eligibleForChild(story, child)) return null;

  const storyRoot = story.rootId ?? story._id;
  const once = {
    childId: child._id,
    taskRoot: task.rootId ?? task._id,
    scheduleKey: storyKey(storyRoot),
  };
  if (await inSession(TaskAssignment.exists(once), session)) return null;

  // The same task is not given twice while the child still has it open
  const alreadyOpen = await inSession(
    TaskAssignment.exists({
      childId: child._id,
      taskId: task._id,
      completedAt: null,
      expiresAt: { $gt: new Date() },
    }),
    session,
  );
  if (alreadyOpen) return null;

  try {
    const [assignment] = await TaskAssignment.create(
      [
        {
          ...once,
          familyId: child.familyId,
          taskId: task._id,
          storyRoot,
          sourceProgressId,
          reasonRule: STORY_LINK_REASON,
          expiresAt: NO_LAST_DAY,
        },
      ],
      { session },
    );
    return assignment;
  } catch (error) {
    if (error.code === 11000) return null; // this source already led to a task
    throw error;
  }
}

/**
 * A completed lesson or story can lead to a home task (FR-FAM-001). A story whose package is
 * published gives the task that package links to; anything else gets the task the rules
 * choose, one of the same domain when there is one. Returns the assignment, or null when this
 * progress should not lead to one. It checks
 * first, instead of relying on the unique index, so that a repeat never causes an error inside a
 * caller's transaction.
 */
export async function assignTaskForProgress(progress, { session } = {}) {
  const content = await inSession(
    Content.findById(progress.contentId).select(
      "type status ageBand ageBands hidden domain mission rootId",
    ),
    session,
  );
  if (!content || !FAMILY_LOOP_RULES.SOURCE_CONTENT_TYPES.includes(content.type)) return null;

  const already = await inSession(
    TaskAssignment.exists({ childId: progress.childId, sourceProgressId: progress._id }),
    session,
  );
  if (already) return null;

  const child = await inSession(Child.findById(progress.childId), session);
  if (!child || child.status !== "active") return null;

  if (content.type === "lesson" && content.mission) {
    return assignLessonMission(child, content, { sourceProgressId: progress._id, session });
  }

  if (content.type === "story") {
    const link = await inSession(
      StoryTask.findOne({ storyId: content._id, status: "published" }).lean(),
      session,
    );
    // Its author gave it no task, so the child gets none for it
    if (link && !link.taskId) return null;
    const linked =
      link &&
      (await assignLinkedTask(child, content, link, { sourceProgressId: progress._id, session }));
    if (linked) return linked;
  }

  // A planet's task the child still has to do comes back after the lesson, so no other is given
  if (
    content.type === "lesson" &&
    PLANET_TASK_DOMAINS.includes(content.domain) &&
    (await waitingTask(child, content.domain, session))
  ) {
    return null;
  }

  const source = { sourceProgressId: progress._id, session };
  return (
    (await assignTask(child, { ...source, domain: content.domain })) ?? assignTask(child, source)
  );
}

/**
 * The lesson's own mission. The assignment points at the lesson, which holds the mission's words. Its
 * author chose it, so the limit of open tasks does not keep it away.
 */
async function assignLessonMission(child, lesson, { sourceProgressId, session }) {
  const taskRoot = lesson.rootId ?? lesson._id;
  const once = { childId: child._id, taskRoot, scheduleKey: LESSON_MISSION };
  if (await inSession(TaskAssignment.exists(once), session)) return null;
  const [assignment] = await TaskAssignment.create(
    [
      {
        ...once,
        familyId: child.familyId,
        taskId: lesson._id,
        sourceProgressId,
        reasonRule: LESSON_MISSION_REASON,
      },
    ],
    { session },
  );
  return assignment;
}

/** The newest open task of this domain that the child has not done yet, or undefined. */
export async function waitingTask(child, domain, session) {
  const open = await inSession(
    TaskAssignment.find({
      childId: child._id,
      familyId: child.familyId,
      childDoneAt: null,
      completedAt: null,
      // A linked task is done with its content, not at home
      "link.kind": { $exists: false },
      forParent: { $ne: true },
      expiresAt: { $gt: new Date() },
    })
      .sort({ assignedAt: -1 })
      .select("taskId")
      .lean(),
    session,
  );
  const ofDomain = await inSession(
    Content.find({
      _id: { $in: open.map((item) => item.taskId) },
      $or: [{ type: "task" }, { mission: { $ne: null } }],
      status: "published",
      domain: { $eq: domain },
    })
      .select("_id")
      .lean(),
    session,
  );
  const taskIds = new Set(ofDomain.map((task) => String(task._id)));
  return open.find((item) => taskIds.has(String(item.taskId)));
}
