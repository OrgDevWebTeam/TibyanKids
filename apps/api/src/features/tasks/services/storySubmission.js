// Sending a whole story to review (Ola's Building a Story, step 5 · Preview, "Send to review"): the
// story, its story mission and its optional second mission go to the Review Admin together, once the
// story and its package are complete in English and Arabic. docs/contracts/story-package.md.
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import Content from "../../content/models/Content.js";
import StoryTask from "../models/StoryTask.js";
import { contentProblems } from "../../content/services/contentProblems.js";
import { storyVideoMissing } from "../../content/services/planetLessons.js";
import { tellReviewer } from "../../content/services/contentNotices.js";

// Only these can be sent. A mission already in review (a story sent back alone) stays as it is.
const SENDABLE = ["draft", "rejected"];

const byId = (id) => ({ _id: { $eq: String(id) } });
const filled = (value) => typeof value === "string" && value.trim() !== "";

const problem = (part, code, field, message) => ({ part, code, field, message });

/**
 * Everything that stops the story going to review, at once. Pure: no database. `part` says where to
 * fix it: "story", "mission", "second" or "package". The story mission is given out after the story,
 * so it needs no day of its own; the second mission does.
 */
export function storyProblems({ story, mission, second, pkg }) {
  const problems = [];

  if (!filled(story.arabic?.title)) {
    problems.push(problem("story", "arabic_title_missing", "arabic.title", "Add the Arabic title"));
  }

  if (!story.level) {
    problems.push(problem("story", "level_missing", "level", "Choose the story's level"));
  }

  if (storyVideoMissing(story)) {
    problems.push(
      problem(
        "story",
        "video_missing",
        "video",
        "Add the story's video, and wait until it is ready",
      ),
    );
  }

  // The task is optional; one that is there is complete
  if (mission) {
    for (const found of contentProblems(mission, "submit")) {
      if (found.code !== "task_date_missing") problems.push({ part: "mission", ...found });
    }
  }

  if (second) {
    for (const found of contentProblems(second, "submit"))
      problems.push({ part: "second", ...found });
  }

  // The parents read the outcomes under the task: a story with no task needs none
  const outcomes = pkg?.outcomes ?? [];
  const competencies = pkg?.outcomeCompetencies ?? [];
  if (mission && !outcomes.some(filled)) {
    problems.push(problem("package", "outcome_missing", "outcomes", "Add at least one outcome"));
  } else if (outcomes.some((outcome, index) => filled(outcome) && !competencies[index]?.length)) {
    problems.push(
      problem(
        "package",
        "outcome_competency_missing",
        "outcomeCompetencies",
        "Choose at least one competency for each outcome",
      ),
    );
  }

  // The parents read them under the story's task, in their own language
  const notes = story.outcomes ?? [];
  if (notes.some((outcome, index) => filled(outcome) && !filled(story.arabic?.outcomes?.[index]))) {
    problems.push(
      problem("story", "outcome_arabic_missing", "arabic.outcomes", "Add every outcome in Arabic"),
    );
  }

  // The challenge is optional; one that is there is complete in both languages, with its answer
  const challenge = pkg?.challenge;
  if (filled(challenge?.prompt)) {
    if (!filled(challenge.arabicPrompt)) {
      problems.push(
        problem(
          "package",
          "challenge_arabic_missing",
          "challenge.arabicPrompt",
          "Add the question in Arabic",
        ),
      );
    }
    if ((challenge.options ?? []).some((option) => !filled(option.arabicText))) {
      problems.push(
        problem(
          "package",
          "challenge_arabic_choice_missing",
          "challenge.options",
          "Add every choice in Arabic",
        ),
      );
    }
    if (challenge.answer === null || challenge.answer === undefined) {
      problems.push(
        problem(
          "package",
          "challenge_answer_missing",
          "challenge.answer",
          "Mark the correct answer",
        ),
      );
    }
  }

  return problems;
}

/**
 * Sends the story and its missions to review together. Returns { sent: true, story } or
 * { sent: false, problems }. The package itself stays a draft until the story is published.
 */
export async function submitStory({ storyId, user }) {
  return inTransaction(async (session) => {
    const story = await Content.findOne({ ...byId(storyId), type: "story" }).session(session);
    if (!story) throw new AppError(404, "Story not found");
    if (!SENDABLE.includes(story.status)) {
      throw new AppError(409, "Only a draft or rejected story can be sent to review");
    }

    const pkg = await StoryTask.findOne({ storyId: { $eq: String(storyId) } }).session(session);
    const [mission, second] = await Promise.all([
      pkg?.taskId ? Content.findOne(byId(pkg.taskId)).session(session) : null,
      pkg?.secondTaskId ? Content.findOne(byId(pkg.secondTaskId)).session(session) : null,
    ]);

    const problems = storyProblems({ story, mission, second, pkg });
    if (problems.length > 0) return { sent: false, problems };

    const now = new Date();
    for (const item of [story, mission, second]) {
      if (!item || !SENDABLE.includes(item.status)) continue;
      item.status = "in_review";
      item.reviewRequired = true;
      item.submittedAt = now;
      await item.save({ session });
      await recordAudit({
        actor: user,
        action: "content.submitted",
        target: { type: "Content", id: item._id },
        session,
      });
    }
    // One notice for the story: its missions are reviewed with it
    await tellReviewer({ content: story, actorId: user._id, session });
    return { sent: true, story };
  });
}
