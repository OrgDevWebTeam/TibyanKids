import mongoose from "mongoose";
import { mappingsFor, matchesMapping } from "./publication.js";
import Content from "../models/Content.js";
import ContentReport from "../models/ContentReport.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import User from "../../accounts/models/User.js";
import AppError from "../../../shared/AppError.js";

export const CAN_SEE_ALL = ["content_admin", "platform_admin", "reviewer"];

export async function assertCompetenciesUsable(item) {
  const map = await mappingsFor([item]);
  if (
    !item.competencies.every(
      (id) => map.has(String(id)) && matchesMapping(map.get(String(id)), item),
    )
  ) {
    throw new AppError(400, "One or more competencies do not exist or are inactive");
  }
}

// Runs the work in a transaction, so a change and its audit event are saved together or not at all.
export async function inTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

// Every version of a piece of content: the root itself and everything pointing to it
export const lineageFilter = (rootId) => ({ $or: [{ rootId }, { _id: rootId }] });

// What the content team gets: the content, with the names of who edited it last, who should
// review it and who rejected it.
// A person is null when nobody is known (older content, or an account that no longer exists).
export async function teamView(contents) {
  const ids = contents.flatMap((content) => [
    content.updatedBy,
    content.assignedReviewer,
    content.rejection?.by,
  ]);
  const users = await User.find({ _id: { $in: ids.filter(Boolean) } })
    .select("name")
    .lean();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  const person = (id) => {
    const user = byId.get(String(id));
    return user ? { id: user._id, name: user.name } : null;
  };

  return contents.map((content) => {
    const { notes, by, at } = content.rejection ?? {};
    return {
      ...content.toJSON(),
      updatedBy: person(content.updatedBy),
      assignedReviewer: person(content.assignedReviewer),
      rejection: content.rejection ? { notes: [...notes], by: person(by), at } : null,
    };
  });
}

export const teamViewOne = async (content) => (await teamView([content]))[0];

/**
 * Missions (tibyan v2, "content admin" · Missions): the story each mission of the list belongs to,
 * as { id, title, status, after }. after: it is the mission the child gets after the story, not the
 * story's second mission. Other content gets story: null.
 */
export async function withStories(views) {
  const taskIds = views.filter((view) => view.type === "task").map((view) => view._id);
  if (taskIds.length === 0) return views;
  const packages = await StoryTask.find({
    $or: [{ taskId: { $in: taskIds } }, { secondTaskId: { $in: taskIds } }],
  })
    .sort({ createdAt: -1 })
    .select("storyId taskId secondTaskId")
    .lean();
  const stories = await Content.find({ _id: { $in: packages.map((found) => found.storyId) } })
    .select("title status")
    .lean();
  const byId = new Map(stories.map((story) => [String(story._id), story]));
  const byTask = new Map();
  // Newest package first: it wins when a mission is in two
  for (const found of packages.toReversed()) {
    const { title = null, status = null } = byId.get(String(found.storyId)) ?? {};
    const story = { id: found.storyId, title, status };
    byTask.set(String(found.taskId), { ...story, after: true });
    if (found.secondTaskId) byTask.set(String(found.secondTaskId), { ...story, after: false });
  }
  return views.map((view) =>
    view.type === "task" ? { ...view, story: byTask.get(String(view._id)) ?? null } : view,
  );
}

// The author can still change these. Rejected content is fixed, then sent to review again.
export const EDITABLE = ["draft", "rejected"];

// Only moderation withdrawals may be corrected from the archive. A closed report
// still records the withdrawal, even after the reporter account is deleted.
export const withdrawn = (contentId, session) =>
  ContentReport.exists({ contentId, unpublishedAt: { $type: "date" } }).session(session);

// The content, or a 404. Read inside the transaction, so two people cannot decide at the same moment.
export async function findForChange(id, session) {
  const content = await Content.findById(id).session(session);
  if (!content) throw new AppError(404, "Content not found");
  return content;
}

// The 409 answer with everything that is missing, for submitting and for publishing
export const notReady = (res, problems) =>
  res.status(409).json({ status: "fail", message: "The content is not ready yet", problems });
