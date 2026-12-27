// The family loop (FR-FAM-001 to FR-FAM-003): a task is assigned to a child, a parent observes it,
// the child reflects on it. The rules are in familyLoopRules.js, the choice of task is in
// selectTask.js (ADR-0008). This file is the only place that touches the database for it.

import AppError from "../../../shared/AppError.js";
import Child from "../../children/models/Child.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { platformZone } from "../../../shared/settings/platformZone.js";
import { dayOf } from "../../../shared/days.js";
import ChildReflection from "../../children/models/ChildReflection.js";
import Competency from "../../progress/models/Competency.js";
import Content from "../../content/models/Content.js";
import GrowthState from "../../progress/models/GrowthState.js";
import TaskAssignment from "../models/TaskAssignment.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import StoryTask from "../models/StoryTask.js";
import { recordObservationEvidence } from "../../progress/services/growthService.js";
import {
  FAMILY_LOOP_RULES,
  PLANET_TASK_DOMAINS,
  assignmentStatus,
  competencyStatusFromGrowth,
} from "./familyLoopRules.js";
import { eligibleForChild, forAge } from "./contentLinking.js";
import { selectTask, toTaskInput } from "./selectTask.js";
import { UNSCHEDULED } from "./missionSchedule.js";
import { NO_LAST_DAY, notesOf, storiesOf, storyIsOver, storyKey } from "./storyTasks.js";
import { feedPet } from "./taskMeals.js";
import { TASKS } from "../../content/models/PlanetOrder.js";
import { orderOf } from "../../content/services/planetOrder.js";

const RECENT_TASKS_LOOKED_AT = 20;
// The reason written on a task that a story's package linked, instead of a rule's choice
export const STORY_LINK_REASON = "RULE_STORY_LINK";
// The mission a Faith or Manners lesson ends with, given once however often the lesson is published
export const LESSON_MISSION_REASON = "RULE_LESSON_MISSION";
const LESSON_MISSION = "lesson";

const inSession = (query, session) => (session ? query.session(session) : query);

// The assignment, but only if it belongs to this child in this family
async function findAssignment(child, assignmentId) {
  const assignment = await TaskAssignment.findOne({
    // A request value is turned into text, and compared as a value only (never as an operator)
    _id: { $eq: String(assignmentId) },
    childId: child._id,
    familyId: child.familyId,
  });
  if (!assignment) throw new AppError(404, "Task not found");
  return assignment;
}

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
async function waitingTask(child, domain, session) {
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

/**
 * The task shown after a planet's lesson (FR-FAM-001): the newest task of the planet's domain that
 * the child still has to do, so it comes back as a reminder, or else a new one of that domain.
 * The mission of the lesson just finished (`lessonId`) comes before both.
 * Returns the task as listTasks shows it, or null when there is none to show.
 */
export async function taskAfterPlanet(child, domain, { lessonId, ...options } = {}) {
  if (lessonId) {
    const own = await TaskAssignment.findOne({
      childId: child._id,
      familyId: child.familyId,
      taskId: { $eq: String(lessonId) },
      scheduleKey: LESSON_MISSION,
      completedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select("_id")
      .lean();
    if (own) return (await listTasks(child, { ...options, assignmentId: own._id }))[0] ?? null;
  }
  const id = await inTransaction(async (session) => {
    // The same lock as feedPet, so two requests at once cannot give two tasks
    const lock = await Child.updateOne(
      { _id: child._id, familyId: child.familyId, status: "active" },
      { $inc: { mealRevision: 1 } },
      { session },
    );
    if (!lock.matchedCount) throw new AppError(404, "Child not found");

    const waiting = await waitingTask(child, domain, session);
    return (waiting ?? (await assignTask(child, { domain, session })))?._id ?? null;
  });
  if (!id) return null;

  const [task] = await listTasks(child, { ...options, assignmentId: id });
  return task ?? null;
}

/**
 * The child's tasks, newest first, each with its status and what was said about it. `zone` is the
 * family's: `today` says whether a task was given on their day. `links` is what linked tasks open.
 */
export async function listTasks(
  child,
  { week, assignmentId, zone = platformZone(), linksOf } = {},
) {
  const filter = {
    childId: child._id,
    familyId: child.familyId,
    ...(assignmentId ? { _id: assignmentId } : {}),
  };

  if (week) {
    const { weekOf, weekRange } = await import("../../../shared/weeks.js");

    const period = weekOf(week);
    const range = weekRange(period.from);

    filter.assignedAt = {
      $gte: range.from,
      $lt: range.to,
    };
  }

  const query = TaskAssignment.find(filter).sort({ assignedAt: -1 });

  if (!week) {
    query.limit(50);
  }

  const assignments = await query.lean();

  if (assignments.length === 0) return [];

  const ids = assignments.map((a) => a._id);
  const [tasks, observations, reflections] = await Promise.all([
    Content.find({ _id: { $in: assignments.map((a) => a.taskId) } })
      .select(
        "rootId title description taskText arabic mission estimatedMinutes domain level competencies hidden",
      )
      .lean(),
    ParentObservation.find({ assignmentId: { $in: ids } })
      .select("assignmentId status note additionalNote additionalNoteAt")
      .lean(),
    ChildReflection.find({ assignmentId: { $in: ids } })
      .select("assignmentId choice")
      .lean(),
  ]);

  const competencyIds = [
    ...new Set(tasks.flatMap((task) => (task.competencies ?? []).map(String))),
  ];

  const valueCompetencies = await Competency.find({
    _id: { $in: competencyIds },
    domain: "character",
    active: true,
  })
    .select("name")
    .lean();

  const valueById = new Map(valueCompetencies.map((item) => [String(item._id), item.name]));

  const taskById = new Map(tasks.map((m) => [String(m._id), m]));
  const observationById = new Map(observations.map((o) => [String(o.assignmentId), o]));
  const reflectionById = new Map(reflections.map((r) => [String(r.assignmentId), r]));

  const day = dayOf(new Date(), zone);
  const links = linksOf ? await linksOf(assignments) : new Map();

  // The newest day first, and in a day the order the content admin gave the tasks
  const order = (await orderOf(TASKS)) ?? [];
  const placeOf = ({ taskId }) => {
    const task = taskById.get(String(taskId));
    const at = order.indexOf(String(task?.rootId ?? taskId));
    return at === -1 ? order.length : at;
  };
  const stories = await storiesOf(assignments);
  // A task deactivated on Taxonomy is no longer asked for, nor one whose story is not live any more;
  // what was done stays in the history
  const shown = assignments.filter(
    (a) => a.completedAt || (!taskById.get(String(a.taskId))?.hidden && !storyIsOver(a, stories)),
  );
  const inOrder = shown
    .map((a) => ({ a, on: dayOf(a.assignedAt, zone), place: placeOf(a) }))
    .sort((x, y) => (x.on === y.on ? x.place - y.place : x.on < y.on ? 1 : -1))
    .map(({ a }) => a);

  return inOrder.map((a) => {
    const task = taskById.get(String(a.taskId));

    const values = [...new Set((task?.competencies ?? []).map(String))]
      .map((id) => valueById.get(id))
      .filter(Boolean);

    const value = !a.forParent && values.length === 1 ? values[0] : null;
    const story = a.storyRoot ? stories.get(String(a.storyRoot)) : null;
    const observation = observationById.get(String(a._id));
    const reflection = reflectionById.get(String(a._id));
    return {
      id: a._id,
      status: assignmentStatus(a),
      childDoneAt: a.childDoneAt ?? null,
      assignedAt: a.assignedAt,
      today: dayOf(a.assignedAt, zone) === day,
      expiresAt: a.expiresAt,
      completedAt: a.completedAt ?? null,
      reasonRule: a.reasonRule ?? null,
      // Done with this content; without it, a parent confirms the task
      link: links.get(String(a._id)) ?? null,
      // A suggestion for the parent, who marks it done; the child's screens leave it out
      forParent: Boolean(a.forParent),
      // The story it came with, and what its author says to the parents about it
      story: story
        ? {
            title: { en: story.title, ar: story.arabic?.title ?? null },
            notes: notesOf(story),
          }
        : null,
      task: task
        ? {
            id: task._id,
            // A lesson's own mission has its words on the lesson
            title: task.mission?.title?.en ?? task.title,
            description: task.description,
            // What the child does, as the content admin wrote it, in both languages
            text: {
              en: task.mission?.task?.en ?? task.taskText ?? null,
              ar: task.mission?.task?.ar ?? task.arabic?.taskText ?? null,
            },
            arabicTitle: task.mission?.title?.ar ?? task.arabic?.title ?? null,
            estimatedMinutes: task.estimatedMinutes,
            domain: a.forParent ? null : task.domain,
            level: task.level,
            value,
          }
        : null,
      observation: observation
        ? {
            status: observation.status,
            note: observation.note,
            additionalNote: observation.additionalNote ?? null,
            additionalNoteAt: observation.additionalNoteAt ?? null,
          }
        : null,
      reflection: reflection ? { choice: reflection.choice } : null,
    };
  });
}

/**
 * A parent says what they saw. In one transaction: the observation is saved, the task is
 * marked completed, the pet is fed when the child did it, and the evidence is recorded
 * (FR-FAM-002). Only a parent can do this, and never for a task linked to content: that one is done
 * with its content. Sending the same
 * clientObservationId again returns the first result instead of saving twice.
 * Returns { observation, evidence, duplicate }.
 */
export async function observeTask({
  child,
  assignmentId,
  userId,
  status,
  note,
  clientObservationId,
  zone = platformZone(),
}) {
  const assignment = await findAssignment(child, assignmentId);
  if (assignment.link?.kind) {
    throw new AppError(409, "This task is done when the child finishes its content");
  }
  if (assignment.forParent) {
    throw new AppError(409, "This is a suggestion for the parent, not something the child did");
  }

  const existing = async () => {
    if (!clientObservationId) return null;
    const found = await ParentObservation.findOne({
      familyId: child.familyId,
      clientObservationId: { $eq: String(clientObservationId) },
    });
    if (!found) return null;
    if (!found.assignmentId.equals(assignment._id)) {
      throw new AppError(409, "This clientObservationId was used for another task");
    }
    return { observation: found, evidence: [], duplicate: true };
  };

  const repeated = await existing();
  if (repeated) return repeated;

  const current = assignmentStatus(assignment);
  if (current === "completed") throw new AppError(409, "This task was already observed");
  if (current === "expired") throw new AppError(409, "This task has expired");

  try {
    return await inTransaction(async (session) => {
      const [observation] = await ParentObservation.create(
        [
          {
            familyId: child.familyId,
            childId: child._id,
            assignmentId: assignment._id,
            observedBy: userId,
            status,
            note,
            clientObservationId,
          },
        ],
        { session },
      );

      assignment.completedAt = observation.createdAt;
      // "Not yet" closes the task without a meal
      if (status !== "not_observed") {
        await feedPet(child, assignment, { at: observation.createdAt, zone, session });
      }
      await assignment.save({ session });

      const evidence = await recordObservationEvidence(observation, { session });
      return { observation, evidence, duplicate: false };
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Two requests arrived together: the other one won
    const raced = await existing();
    if (raced) return raced;
    throw new AppError(409, "This task was already observed");
  }
}

/**
 * The parent did what was suggested to them. Nothing is recorded about the child: no observation, no
 * evidence and no meal. Doing it again gives the same answer. Returns { assignment, duplicate }.
 */
export async function finishSuggestion({ child, assignmentId }) {
  if (child.status !== "active") throw new AppError(403, "Active child consent is required");
  const assignment = await findAssignment(child, assignmentId);
  if (!assignment.forParent) {
    throw new AppError(409, "Only a suggestion for the parent is marked done");
  }
  const now = new Date();
  const saved = await TaskAssignment.findOneAndUpdate(
    { _id: assignment._id, completedAt: null, expiresAt: { $gt: now } },
    { $set: { completedAt: now } },
    { returnDocument: "after" },
  );
  if (saved) return { assignment: saved, duplicate: false };

  const current = await findAssignment(child, assignmentId);
  if (!current.completedAt) throw new AppError(409, "This task has expired");
  return { assignment: current, duplicate: true };
}

/**
 * The child says how the task felt. One reflection per task, never evidence. Sending the same
 * choice again returns the first reflection (a safe retry); a different choice is refused.
 * Returns { reflection, duplicate }.
 */
export async function reflectOnTask({ child, assignmentId, choice }) {
  const assignment = await findAssignment(child, assignmentId);

  const existing = async () => {
    const found = await ChildReflection.findOne({ assignmentId: assignment._id });
    if (!found) return null;
    if (found.choice !== choice) {
      throw new AppError(409, "This task already has a different reflection");
    }
    return { reflection: found, duplicate: true };
  };

  const repeated = await existing();
  if (repeated) return repeated;

  if (assignmentStatus(assignment) === "expired") {
    throw new AppError(409, "This task has expired");
  }

  try {
    const reflection = await ChildReflection.create({
      familyId: child.familyId,
      childId: child._id,
      assignmentId: assignment._id,
      choice,
    });
    return { reflection, duplicate: false };
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Two requests arrived together: the other one won
    const raced = await existing();
    if (raced) return raced;
    throw error;
  }
}

export async function addTaskNote({ child, assignmentId, userId, note }) {
  if (child.status !== "active") {
    throw new AppError(403, "Active child consent is required");
  }

  const assignment = await findAssignment(child, assignmentId);

  if (assignmentStatus(assignment) !== "completed") {
    throw new AppError(409, "The task must be observed first");
  }

  const now = new Date();
  if (now.getTime() - assignment.completedAt.getTime() >= 24 * 60 * 60 * 1000) {
    throw new AppError(409, "The note window has expired");
  }

  const scope = {
    assignmentId: assignment._id,
    childId: child._id,
    familyId: child.familyId,
  };

  const observation = await ParentObservation.findOneAndUpdate(
    {
      ...scope,
      additionalNote: { $exists: false },
    },
    {
      $set: {
        additionalNote: note,
        additionalNoteAt: now,
        additionalNoteBy: userId,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (observation) return observation;

  const existing = await ParentObservation.findOne(scope);

  if (!existing) {
    throw new AppError(404, "Observation not found");
  }

  if (existing.additionalNote === note) {
    return existing;
  }

  throw new AppError(409, "An additional note already exists");
}
