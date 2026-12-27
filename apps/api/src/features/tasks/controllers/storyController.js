import { rewardJustNow } from "../../progress/services/rewardService.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import {
  completeStory,
  getPackage,
  taskForStory,
  publishPackage,
  saveDraftPackage,
} from "../services/storyTaskService.js";
import { submitStory } from "../services/storySubmission.js";
import AppError from "../../../shared/AppError.js";
import { findChildInFamily } from "../../../shared/security/findChildInFamily.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { storyTaskQuery } from "../validation/storyValidation.js";

// The roles that read a package itself, in any status. A parent only gets the task, for a child.
const CONTENT_TEAM = ["content_admin", "reviewer", "platform_admin"];

// What the content team sees of a package. Built field by field, so nothing leaves by accident.
const packageView = (pkg) => ({
  id: pkg._id,
  storyId: pkg.storyId,
  taskId: pkg.taskId ?? null,
  secondTaskId: pkg.secondTaskId ?? null,
  status: pkg.status,
  outcomes: [...pkg.outcomes],
  // Packages from before an outcome could have several hold one name, or null, for each
  outcomeCompetencies: (pkg.outcomeCompetencies ?? []).map((names) => [names ?? []].flat()),
  vocabulary: pkg.vocabulary.map(({ word, meaning }) => ({ word, meaning })),
  challenge: {
    prompt: pkg.challenge?.prompt ?? null,
    arabicPrompt: pkg.challenge?.arabicPrompt ?? null,
    options: (pkg.challenge?.options ?? []).map(({ text, arabicText }) => ({
      text,
      arabicText: arabicText ?? null,
    })),
    answer: pkg.challenge?.answer ?? null,
  },
  publishedAt: pkg.publishedAt ?? null,
  createdAt: pkg.createdAt,
  updatedAt: pkg.updatedAt,
});

// FR-STORY-001: create the package of a story as a draft, or replace its draft.
// 201 for a new package, 200 when an existing draft was replaced.
export async function saveStoryTask(req, res) {
  const { package: pkg, created } = await saveDraftPackage({
    storyId: req.params.id,
    user: req.user,
    data: req.body,
  });
  res.status(created ? 201 : 200).json({ status: "success", package: packageView(pkg) });
}

// FR-STORY-001: publish the package. A package that is not complete is answered with 409 and the
// full list of what is missing.
export async function publishStoryTask(req, res) {
  const result = await publishPackage({ storyId: req.params.id, user: req.user });

  if (!result.published) {
    return res.status(409).json({
      status: "fail",
      message: "The package cannot be published yet",
      problems: result.problems,
    });
  }
  res.json({ status: "success", package: packageView(result.package) });
}

// Building a Story, "Send to review": the story and its missions go to review together. A story that
// is not complete is answered with 409 and everything that is missing, each with where to fix it.
export async function submitStoryForReview(req, res) {
  const result = await submitStory({ storyId: req.params.id, user: req.user });
  if (!result.sent) {
    return res.status(409).json({
      status: "fail",
      message: "The story is not ready yet",
      problems: result.problems,
    });
  }
  const { story } = result;
  res.json({
    status: "success",
    story: { id: story._id, status: story.status, submittedAt: story.submittedAt },
  });
}

// API-006: the content team reads the package. A parent asks for the task of a story for one of
// their children (?childId=), and only gets it when the child's age band suits it.
export async function getStoryTask(req, res) {
  const query = storyTaskQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  if (CONTENT_TEAM.includes(req.user.role)) {
    const pkg = await getPackage(req.params.id);
    return res.json({ status: "success", package: packageView(pkg) });
  }

  if (!query.data.childId) {
    return invalidInput(res, [{ path: ["childId"], message: "childId is required" }]);
  }
  const child = await findChildInFamily(req, query.data.childId);

  const result = await taskForStory({ storyId: req.params.id, child });
  // The same answer whether there is no package or it is not for this child
  if (!result) throw new AppError(404, "Task not found");

  res.json({ status: "success", ...result });
}

// FR-STORY-002: a parent says their child finished a story. 201 the first time, 200 when it was
// already completed. The answer carries the task that came with it, if any.
export async function completeChildStory(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  const { progress, created, task } = await completeStory({
    child,
    storyId: req.params.storyId,
  });

  res.status(created ? 201 : 200).json({
    status: "success",
    created,
    progress: {
      id: progress._id,
      storyId: progress.contentId,
      status: progress.status,
      completedAt: progress.completedAt,
    },
    task,
    reward: await rewardJustNow(child),
  });
}
