// Story task packages (FR-STORY-001, API-006): a Content Admin links a story to its family task,
// publishes the package once it is complete, and a child gets the task of a story they may see.
// The rules for "complete" are in contentLinking.js. This file is the only place that touches the
// database for them.
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import Content from "../../content/models/Content.js";
import StoryTask from "../models/StoryTask.js";
import { eligibleForChild, packageProblems } from "./contentLinking.js";
import TaskAssignment from "../models/TaskAssignment.js";
import Progress from "../../progress/models/Progress.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";

// A request value is turned into text, and compared as a value only (never as an operator)
const byId = (id) => ({ _id: { $eq: String(id) } });
const byStory = (storyId) => ({ storyId: { $eq: String(storyId) } });

// The audit log records a package as a "StoryTask", next to the other content events
const auditTarget = (pkg) => ({ type: "StoryTask", id: pkg._id });

/** The story, or a 404. A story that is still a draft is fine: the package is prepared meanwhile. */
async function findStory(storyId) {
  const story = await Content.findOne({ ...byId(storyId), type: "story" }).lean();
  if (!story) throw new AppError(404, "Story not found");
  return story;
}

/**
 * Creates the package of a story as a draft, or replaces the content of its draft. `data` is the
 * validated body: { taskId, secondTaskId, outcomes, outcomeCompetencies, vocabulary, challenge }. Returns { package, created }.
 */
export async function saveDraftPackage({ storyId, user, data }) {
  await findStory(storyId);

  try {
    return await inTransaction(async (session) => {
      const existing = await StoryTask.findOne(byStory(storyId)).session(session);

      if (existing) {
        if (existing.status !== "draft") {
          throw new AppError(409, "Only a draft package can be edited");
        }
        existing.set({
          taskId: data.taskId ?? null,
          secondTaskId: data.secondTaskId ?? null,
          outcomes: data.outcomes,
          outcomeCompetencies: data.outcomeCompetencies ?? [],
          vocabulary: data.vocabulary,
        });
        existing.set("challenge.prompt", data.challenge?.prompt);
        existing.set("challenge.arabicPrompt", data.challenge?.arabicPrompt);
        existing.set("challenge.options", data.challenge?.options ?? []);
        existing.set("challenge.answer", data.challenge?.answer ?? null);
        await existing.save({ session });
        await recordAudit({
          actor: user,
          action: "content.updated",
          target: auditTarget(existing),
          session,
        });
        return { package: existing, created: false };
      }

      const [created] = await StoryTask.create([{ ...data, storyId, createdBy: user._id }], {
        session,
      });
      await recordAudit({
        actor: user,
        action: "content.created",
        target: auditTarget(created),
        session,
      });
      return { package: created, created: true };
    });
  } catch (error) {
    // Two requests created the package at the same moment: the other one won
    if (error.code === 11000) throw new AppError(409, "This story already has a package");
    throw error;
  }
}

/**
 * Publishes the package of a story, but only if packageProblems finds nothing wrong (FR-STORY-001:
 * "cannot publish without the required mappings and approvals"). The package and its audit event are
 * saved together. Returns { published: true, package }, or { published: false, problems } with the
 * reasons, so the admin can fix them all in one go.
 */
export async function publishPackage({ storyId, user }) {
  return inTransaction(async (session) => {
    const pkg = await StoryTask.findOne(byStory(storyId)).session(session);
    if (!pkg) throw new AppError(404, "This story has no package");
    if (pkg.status === "published") throw new AppError(409, "This package is already published");
    if (pkg.status === "archived")
      throw new AppError(409, "An archived package cannot be published");

    const [story, task] = await Promise.all([
      Content.findOne(byId(pkg.storyId)).session(session).lean(),
      pkg.taskId ? Content.findOne(byId(pkg.taskId)).session(session).lean() : null,
    ]);

    const problems = packageProblems({
      story,
      task,
      outcomes: pkg.outcomes,
      hasTask: Boolean(pkg.taskId),
    });
    if (problems.length > 0) return { published: false, problems };

    pkg.status = "published";
    pkg.publishedBy = user._id;
    await pkg.save({ session });
    await recordAudit({
      actor: user,
      action: "content.published",
      target: auditTarget(pkg),
      session,
    });
    return { published: true, package: pkg };
  });
}

/**
 * After a story or its task was published: the draft package that links them goes live once both are,
 * so the child gets the story's task. The author has no button for it. A package that is not
 * complete stays a draft. Part of the caller's transaction.
 */
export async function publishReadyPackages({ content, user, session }) {
  if (!["story", "task"].includes(content.type)) return;
  const field = content.type === "story" ? "storyId" : "taskId";
  const drafts = await StoryTask.find({ [field]: content._id, status: "draft" }).session(session);
  for (const pkg of drafts) {
    const [story, task] = [
      await Content.findOne(byId(pkg.storyId)).session(session).lean(),
      pkg.taskId ? await Content.findOne(byId(pkg.taskId)).session(session).lean() : null,
    ];
    if (
      packageProblems({ story, task, outcomes: pkg.outcomes, hasTask: Boolean(pkg.taskId) })
        .length > 0
    )
      continue;
    pkg.status = "published";
    pkg.publishedBy = user._id;
    await pkg.save({ session });
    await recordAudit({
      actor: user,
      action: "content.published",
      target: auditTarget(pkg),
      session,
    });
  }
}

/** The package of a story in any status, for the content team. */
export async function getPackage(storyId) {
  const pkg = await StoryTask.findOne(byStory(storyId)).lean();
  if (!pkg) throw new AppError(404, "This story has no package");
  return pkg;
}

/**
 * What a child may see of a story's task (API-006). Returns null (so the caller answers 404)
 * unless the package is published and both the story and the task are published and suitable
 * for the child's age band. `child` is a child the caller has already shown to be in their family.
 */
export async function taskForStory({ storyId, child }) {
  const pkg = await StoryTask.findOne({ ...byStory(storyId), status: "published" }).lean();
  if (!pkg) return null;

  const [story, task] = await Promise.all([
    Content.findOne(byId(pkg.storyId)).lean(),
    pkg.taskId ? Content.findOne(byId(pkg.taskId)).lean() : null,
  ]);
  if (!eligibleForChild(story, child)) return null;
  if (pkg.taskId && !eligibleForChild(task, child)) return null;

  return {
    story: { id: story._id, title: story.title },
    // null for a story that comes without a task
    task: task && {
      id: task._id,
      title: task.title,
      description: task.description,
      estimatedMinutes: task.estimatedMinutes,
      domain: task.domain,
      level: task.level,
    },
    outcomes: pkg.outcomes,
    vocabulary: pkg.vocabulary,
    // The question and the choices only: there is no correct answer to leak
    challenge: pkg.challenge?.prompt
      ? { prompt: pkg.challenge.prompt, options: pkg.challenge.options }
      : null,
  };
}

/**
 * A child finishes a story (FR-STORY-002: read the story and receive a real-life task in one
 * journey). The completed story is saved as the child's progress, with no score: only taking part is
 * proven, so a client can never inflate the Growth Map. The existing hook on Progress then records
 * the evidence and gives the child a task (the story's own, if its package is published).
 *
 * `child` is a child the caller has already shown to be in their family. Completing the same story
 * again changes nothing and returns the first result. Returns { progress, created, task }, where
 * task is the task that came with it, or null.
 */
export async function completeStory({ child, storyId }) {
  const story = await Content.findOne({ ...byId(storyId), type: "story" }).lean();
  // The same answer for a story that does not exist and one that is not for this child
  if (!eligibleForChild(story, child)) throw new AppError(404, "Story not found");

  // Like a recording, learning data about a child needs active consent
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const find = () => Progress.findOne({ childId: child._id, contentId: story._id });
  let progress = await find();
  let created = false;

  if (!progress) {
    try {
      progress = await Progress.create({
        familyId: child.familyId,
        childId: child._id,
        contentId: story._id,
        status: "completed",
      });
      created = true;
    } catch (error) {
      // Two requests completed the story at the same moment: the first one was saved
      if (error.code !== 11000) throw error;
      progress = await find();
    }
  } else if (progress.status !== "completed") {
    progress.status = "completed";
    await progress.save();
    created = true;
  }

  return { progress, created, task: await taskOfProgress(child, progress) };
}

// The task that completing this progress gave the child, or null
async function taskOfProgress(child, progress) {
  const assignment = await TaskAssignment.findOne({
    childId: child._id,
    sourceProgressId: progress._id,
  }).lean();
  if (!assignment) return null;

  const task = await Content.findById(assignment.taskId)
    .select("title description estimatedMinutes domain level")
    .lean();
  if (!task) return null;

  return {
    assignmentId: assignment._id,
    expiresAt: assignment.expiresAt,
    reasonRule: assignment.reasonRule ?? null,
    task: {
      id: task._id,
      title: task.title,
      description: task.description,
      estimatedMinutes: task.estimatedMinutes,
      domain: task.domain,
      level: task.level,
    },
  };
}
