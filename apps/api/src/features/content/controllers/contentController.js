import { arrange, orderOf } from "../services/planetOrder.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { today } from "./reviewOperations.js";
import mongoose from "mongoose";
import { byHand, mappingsFor, matchesMapping, publicationBlock } from "../services/publication.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import Content from "../models/Content.js";
import ContentReport from "../models/ContentReport.js";
import StoryTask from "../../tasks/models/StoryTask.js";
import { publishReadyPackages } from "../../tasks/services/storyTaskService.js";
import User from "../../accounts/models/User.js";
import {
  atLevel,
  eligibleForChild,
  familyOnly,
  forAge,
} from "../../tasks/services/contentLinking.js";
import { CONTENT_HISTORY_ACTIONS, historyView } from "../services/contentHistory.js";
import { tellAuthor, tellReviewer } from "../services/contentNotices.js";
import { finishedRoots, rootOf } from "../services/finishedContent.js";
import { playable } from "../services/planetCatalog.js";
import { contentProblems } from "../services/contentProblems.js";
import { REVIEWER_ROLES } from "../services/reviewRules.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { textsOf } from "../services/contentTexts.js";
import { packageOf } from "./contentTextsController.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { findChildInFamily } from "../../../shared/security/findChildInFamily.js";
import { LEVEL_DOMAINS, childLevel } from "../../progress/services/childLevel.js";
import {
  contentChildQuery,
  contentHistoryQuery,
  listContentQuery,
} from "../validation/contentValidation.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";

const CAN_SEE_ALL = ["content_admin", "platform_admin", "reviewer"];

async function assertCompetenciesUsable(item) {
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
async function inTransaction(work) {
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

// A parent can ask for what suits one of their children (API-006). Returns that child, or null when
// no childId was given. The child must be in the parent's family. Staff have no children, so the
// content team cannot use it (they have the ageBand filter).
async function childForRequest(req, childId) {
  if (childId === undefined) return null;
  if (!["parent", "child"].includes(req.user.role)) {
    throw new AppError(400, "childId can only be used by a parent");
  }
  return findChildInFamily(req, childId);
}

// Staff and reviewers must see their changes at once, so only what everyone else reads (published
// content) is cached. The permission checks still run on every request.
function readContent(user, keyParts, load) {
  if (CAN_SEE_ALL.includes(user.role)) return load();
  return publishedContentCache.getOrLoad(JSON.stringify(keyParts), load);
}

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

const teamViewOne = async (content) => (await teamView([content]))[0];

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

// Families and teachers read published content, but never who on the team worked on it. The task has
// a day, and nothing holds it back until that day yet, so it is hidden too.
const HIDDEN_FROM_READERS =
  "-material.questions.answer -updatedBy -assignedReviewer -rejection -taskText -mission -taskDate -taskDates -starter -link -daily -arabic.taskText -video.storageKey -publishDate -publishedBy -publishedAt";

// The author can still change these. Rejected content is fixed, then sent to review again.
const EDITABLE = ["draft", "rejected"];

export async function listContent(req, res) {
  const {
    page,
    limit,
    status,
    childId,
    search,
    pillar,
    editedWithinDays,
    sort,
    domains,
    statuses,
    mine,
    family,
    ...filters
  } = listContentQuery.parse(req.query);
  const child = await childForRequest(req, childId);
  if (domains && filters.domain) throw new AppError(400, "Ask for domain or domains, not both");
  if (statuses && status) throw new AppError(400, "Ask for status or statuses, not both");
  const asked = domains ?? (filters.domain ? [filters.domain] : []);

  const filter = { ...filters };
  if (domains) filter.domain = { $in: domains.map(String) };
  if (pillar) filter.pillars = pillar;
  if (editedWithinDays) {
    filter.updatedAt = { $gte: new Date(Date.now() - editedWithinDays * 24 * 60 * 60 * 1000) };
  }
  // A title that has the words, or the code itself (CW-0124, any case)
  if (search) {
    const letters = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$and = [
      { $or: [{ title: { $regex: letters, $options: "i" } }, { code: search.toUpperCase() }] },
    ];
  }
  if (family) filter.$and = [...(filter.$and ?? []), familyOnly(family === "true")];
  const isTeam = CAN_SEE_ALL.includes(req.user.role);

  if (isTeam) {
    if (status) filter.status = status;
    if (statuses) filter.status = { $in: statuses.map(String) };
    if (mine) filter.createdBy = req.user._id;
  } else {
    filter.status = "published";
    // Deactivated on Taxonomy: only the team sees it
    filter.hidden = { $ne: true };
    filter.$or = [
      { "material.format": { $ne: "faith" } },
      { reviewedBy: { $ne: null }, approvedAt: { $ne: null } },
    ];
  }

  if (child) {
    // Only the child's age band. Asking for another band as well leaves nothing to show.
    if (filter.ageBand && filter.ageBand !== child.ageBand) {
      return res.json({ status: "success", total: 0, page, pages: 0, items: [] });
    }
    filter.ageBand = child.ageBand;
    // The planets' lessons and stories: only the child's level (src/features/progress/services/childLevel.js)
    const levelled = asked.length > 0 && asked.every((domain) => LEVEL_DOMAINS.includes(domain));
    if (filter.type === "story" || levelled) {
      filter.level = (await childLevel(child)).name;
    }
  }

  // A task or a story can be for several age bands, and a story for several levels
  if (filter.ageBand) {
    filter.$and = [...(filter.$and ?? []), forAge(filter.ageBand)];
    delete filter.ageBand;
  }
  if (filter.level) {
    filter.$and = [...(filter.$and ?? []), atLevel(filter.level)];
    delete filter.level;
  }

  const { items, total } = await readContent(req.user, ["list", filter, page, limit], async () => {
    const [found, count] = await Promise.all([
      Content.find(filter)
        .select(isTeam ? "" : HIDDEN_FROM_READERS)
        .sort(sort === "edited" ? { updatedAt: -1, _id: -1 } : { createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Content.countDocuments(filter),
    ]);
    return { items: found, total: count };
  });

  // After the cache, which every family shares: only this child's own progress is added
  const finished = child && (await finishedRoots({ childId: child._id, familyId: child.familyId }));
  // The Story planet opens the first story not done, in the content admin's order
  const storyPlanet = child && filter.type === "story" && filter.domain === "future_skills";
  const ordered = storyPlanet ? arrange(items, await orderOf("story"), rootOf) : items;
  const shown = finished
    ? ordered.map((item) => ({ ...item.toJSON(), done: finished.has(rootOf(item)) }))
    : items;

  res.json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
    items: isTeam ? await withStories(await teamView(items)) : shown,
  });
}

/** The title of what a task is linked to, for the team: `{ en, ar }`, or null. */
async function linkedTitle({ link }) {
  if (link?.kind !== "content") return null;
  const found = await Content.findOne({
    $or: [{ rootId: link.contentRoot }, { _id: link.contentRoot }],
    status: "published",
  })
    .select("title arabic.title")
    .lean();
  return found ? { en: found.title, ar: found.arabic?.title ?? null } : null;
}

export async function getContent(req, res) {
  const { childId } = contentChildQuery.parse(req.query);
  const child = await childForRequest(req, childId);
  const isTeam = CAN_SEE_ALL.includes(req.user.role);
  const content = await readContent(req.user, ["one", req.params.id], () =>
    Content.findById(req.params.id).select(isTeam ? "+reviewComments" : HIDDEN_FROM_READERS),
  );

  const visible =
    content &&
    (isTeam ||
      (content.status === "published" &&
        !content.hidden &&
        (content.material?.format !== "faith" || (content.reviewedBy && content.approvedAt))));

  // For a child, the same answer as content that does not exist
  if (!visible || (child && !eligibleForChild(content, child))) {
    throw new AppError(404, "Content not found");
  }

  res.json({
    ...(isTeam
      ? {
          today: today(),
          timeZone: settings.timeZone,
          texts: textsOf(content, await packageOf(content)),
          linkedTitle: await linkedTitle(content),
        }
      : {}),
    status: "success",
    content: isTeam ? await teamViewOne(content) : content,
  });
}

/** A task can only be linked to a published lesson or story. */
async function assertLinkUsable({ kind, contentRoot }) {
  if (kind !== "content") return;
  const root = { $eq: String(contentRoot) };
  const found = await Content.findOne({
    $or: [{ rootId: root }, { _id: root }],
    status: "published",
    type: { $in: ["lesson", "story"] },
  })
    .select("type domain material video.status")
    .lean();
  // A child must be able to finish it, or the task would stay open
  if (!found || !playable(found))
    throw new AppError(
      400,
      "The linked content must be a published lesson with questions or a video, or a story with a video",
    );
}

export async function createContent(req, res) {
  if (req.body.link) await assertLinkUsable(req.body.link);
  if (req.body.competencies) {
    await assertCompetenciesUsable(req.body);
  }

  const content = await inTransaction(async (session) => {
    const [created] = await Content.create(
      [
        {
          ...req.body,
          link: req.body.link ?? undefined,
          level: req.body.level ?? undefined,
          domain: req.body.domain ?? undefined,
          createdBy: req.user._id,
          updatedBy: req.user._id,
        },
      ],
      {
        session,
      },
    );
    await recordAudit({
      actor: req.user,
      action: "content.created",
      target: { type: "Content", id: created._id },
      session,
    });
    return created;
  });

  res.status(201).json({ status: "success", content: await teamViewOne(content) });
}

export async function updateContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await Content.findById(req.params.id).session(session);

    if (!found) {
      throw new AppError(404, "Content not found");
    }

    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only draft or rejected content can be updated");
    }

    // The main domain is always one of the pillars. Changing only the domain replaces it there.
    // null puts a task on no planet: a family task
    if (req.body.domain === null && found.type !== "task") {
      throw new AppError(400, "Only a task can be on no planet");
    }
    const domain = req.body.domain === undefined ? found.domain : req.body.domain;
    // A family task's pillars have no planet to replace, so the new one goes first
    const kept = found.domain ? found.pillars : [null, ...found.pillars];
    const pillars = req.body.pillars ?? [
      ...new Set(
        kept.map((pillar) => (pillar === (found.domain ?? null) ? domain : pillar)).filter(Boolean),
      ),
    ];
    if (domain && !pillars.includes(domain)) {
      throw new AppError(400, "The pillars must include the main domain");
    }

    if (found.type === "story" && req.body.domain && req.body.domain !== "future_skills") {
      throw new AppError(400, "A story is always on the Story planet");
    }

    if (req.body.level === null && found.type !== "task") {
      throw new AppError(400, "Only a task can be for every level");
    }

    found.set({ ...req.body, pillars });
    if (req.body.level === null) found.level = undefined;
    if (req.body.domain === null) found.domain = undefined;
    // null takes the linked content away
    if (req.body.link === null) found.link = undefined;
    // One age band sent alone replaces them all
    if (req.body.ageBand && !req.body.ageBands) found.ageBands = undefined;
    if (req.body.level && !req.body.levels) found.levels = undefined;
    if (req.body.link) await assertLinkUsable(req.body.link);
    if (req.body.competencies || req.body.ageBand || req.body.level)
      await assertCompetenciesUsable(found);
    found.updatedBy = req.user._id;
    await found.save({ session });

    // Only the names of the changed fields are logged, never their content
    await recordAudit({
      actor: req.user,
      action: "content.updated",
      target: { type: "Content", id: found._id },
      meta: { field: Object.keys(req.body).join(",").slice(0, 200) },
      session,
    });
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

// Only moderation withdrawals may be corrected from the archive. A closed report
// still records the withdrawal, even after the reporter account is deleted.
const withdrawn = (contentId, session) =>
  ContentReport.exists({ contentId, unpublishedAt: { $type: "date" } }).session(session);

// Published content is never edited. A new draft version is made from it instead (FR-CMS-001).
export async function createContentVersion(req, res) {
  const content = await inTransaction(async (session) => {
    const source = await Content.findById(req.params.id).session(session);

    if (!source) {
      throw new AppError(404, "Content not found");
    }

    const rootId = source.rootId ?? source._id;
    const correction = source.status === "archived" && (await withdrawn(source._id, session));
    if (source.status !== "published" && !correction) {
      throw new AppError(409, "Only published or withdrawn content can get a new version");
    }
    if (
      correction &&
      (await Content.exists({
        ...lineageFilter(rootId),
        version: { $gt: source.version },
        $and: [{ $or: [{ status: "published" }, { publishedAt: { $ne: null } }] }],
      }).session(session))
    ) {
      throw new AppError(409, "Use the most recent published version");
    }
    const open = await Content.exists({
      ...lineageFilter(rootId),
      status: { $in: ["draft", "in_review", "approved", "rejected"] },
    }).session(session);

    if (open) {
      throw new AppError(409, "A newer version of this content is already in progress");
    }

    // Discarded drafts can already occupy the next version number.
    const latest = await Content.findOne(lineageFilter(rootId))
      .sort({ version: -1 })
      .select("version")
      .session(session);
    // The approval is not copied: review-required content must be approved again
    const [created] = await Content.create(
      [
        {
          title: source.title,
          code: source.code,
          type: source.type,
          description: source.description,
          material: source.material,
          ageBand: source.ageBand,
          ageBands: source.ageBands,
          language: source.language,
          domain: source.domain,
          level: source.level,
          levels: source.levels,
          estimatedMinutes: source.estimatedMinutes,
          competencies: source.competencies,
          pillars: source.pillars,
          outcomes: source.outcomes,
          challenge: source.challenge,
          taskText: source.taskText,
          taskDate: source.taskDate,
          daily: source.daily,
          taskDates: source.taskDates,
          starter: source.starter,
          link: source.link,
          arabic: source.arabic,
          faith: source.faith,
          manners: source.manners,
          // A story's was dropped (its outcomes speak to the parents instead)
          mission: source.type === "story" ? undefined : source.mission,
          video: source.video,
          reviewRequired: Boolean(correction) || source.reviewRequired,
          status: "draft",
          version: latest.version + 1,
          rootId,
          previousVersion: source._id,
          createdBy: req.user._id,
          updatedBy: req.user._id,
        },
      ],
      { session },
    );

    await recordAudit({
      actor: req.user,
      action: "content.version_created",
      target: { type: "Content", id: created._id },
      session,
    });
    return created;
  });

  res.status(201).json({ status: "success", content: await teamViewOne(content) });
}

export async function listContentVersions(req, res) {
  const content = await Content.findById(req.params.id);

  if (!content) {
    throw new AppError(404, "Content not found");
  }

  const rootId = content.rootId ?? content._id;
  const versions = await Content.find(lineageFilter(rootId)).sort({ version: 1 });

  res.json({
    status: "success",
    rootId,
    count: versions.length,
    versions: await teamView(versions),
  });
}

// The content, or a 404. Read inside the transaction, so two people cannot decide at the same moment.
async function findForChange(id, session) {
  const content = await Content.findById(id).session(session);
  if (!content) throw new AppError(404, "Content not found");
  return content;
}

// The 409 answer with everything that is missing, for submitting and for publishing
const notReady = (res, problems) =>
  res.status(409).json({ status: "fail", message: "The content is not ready yet", problems });

/** GET /content/:id/problems: what is missing, to show before anyone presses submit or publish. */
export async function getContentProblems(req, res) {
  const content = await Content.findById(req.params.id);
  if (!content) throw new AppError(404, "Content not found");

  // Nothing is missing from content that is, or was, published
  const done = ["published", "archived"].includes(content.status);
  const publish = done ? [] : contentProblems(content, "publish");
  if (content.status === "approved" && !publish.length) {
    const block = publicationBlock(content, await mappingsFor([content]));
    if (block)
      publish.push({
        code: block,
        field: block === "mapping" ? "competencies" : "publishDate",
        message: "Publication blocked: " + block,
      });
  }
  res.json({
    status: "success",
    submit: done ? [] : contentProblems(content, "submit"),
    publish,
  });
}

const HISTORY_PAGE_SIZE = 50;

/**
 * GET /content/:id/history: what the team did to this content, in all its versions, the newest first.
 * `before` (an event id) gives the next page. What families reported is not here: the team never
 * sees who reported.
 */
export async function listContentHistory(req, res) {
  const query = contentHistoryQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const content = await Content.findById(req.params.id);
  if (!content) throw new AppError(404, "Content not found");

  const versions = await Content.find(lineageFilter(content.rootId ?? content._id))
    .select("version")
    .lean();
  const filter = {
    targetType: "Content",
    targetId: { $in: versions.map((version) => version._id) },
    action: { $in: CONTENT_HISTORY_ACTIONS },
    result: "success",
  };
  const { before } = query.data;
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };

  const found = await AuditEvent.find(filter)
    .sort({ _id: -1 })
    .limit(HISTORY_PAGE_SIZE + 1)
    .lean();
  const page = found.slice(0, HISTORY_PAGE_SIZE);
  const actors = await User.find({ _id: { $in: page.map((event) => event.actorId) } })
    .select("name")
    .lean();

  res.json({
    status: "success",
    events: historyView({ events: page, versions, actors }),
    next: found.length > HISTORY_PAGE_SIZE ? page.at(-1)._id : null,
  });
}

// Sends a draft to review, or rejected content again after it was fixed
export async function submitForReview(req, res) {
  let problems = [];
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only draft or rejected content can be submitted for review");
    }
    problems = contentProblems(found, "submit");
    if (problems.length > 0) return null;

    found.status = "in_review";
    found.reviewRequired = true;
    found.submittedAt = new Date();
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.submitted",
      target: { type: "Content", id: found._id },
      session,
    });
    await tellReviewer({ content: found, actorId: req.user._id, session });
    return found;
  });

  if (!content) return notReady(res, problems);
  res.json({ status: "success", content: await teamViewOne(content) });
}

/** GET /content/reviewers: who can be chosen as a reviewer, by name. Never their email. */
export async function listReviewers(req, res) {
  const users = await User.find({ role: { $in: REVIEWER_ROLES }, status: "active" })
    .select("name role")
    .sort({ name: 1 })
    .lean();

  res.json({
    status: "success",
    reviewers: users.map((user) => ({ id: user._id, name: user.name, role: user.role })),
  });
}

/** PATCH /content/:id/reviewer: chooses or changes the reviewer, until the content is approved. */
export async function assignReviewer(req, res) {
  const { reviewerId } = req.body;

  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (![...EDITABLE, "in_review"].includes(found.status)) {
      throw new AppError(409, "The reviewer can only be changed before the content is approved");
    }

    if (reviewerId) {
      const reviewer = await User.exists({
        _id: { $eq: String(reviewerId) },
        role: { $in: REVIEWER_ROLES },
        status: "active",
      }).session(session);
      if (!reviewer) throw new AppError(400, "This person cannot review content");
      if (found.createdBy.equals(reviewerId)) {
        throw new AppError(409, "The author cannot review their own content");
      }
    }

    const isNewReviewer = !found.assignedReviewer?.equals(reviewerId);
    found.assignedReviewer = reviewerId ?? undefined;
    // Not an edit of the content: "saved 2 minutes ago" must not change
    await found.save({ session, timestamps: false });

    await recordAudit({
      actor: req.user,
      action: "content.reviewer_changed",
      target: { type: "Content", id: found._id },
      session,
    });
    // Before it is submitted there is nothing to review yet: submitting tells them
    if (found.status === "in_review" && isNewReviewer) {
      await tellReviewer({ content: found, actorId: req.user._id, session });
    }
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

export async function approveContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (found.status !== "in_review") {
      throw new AppError(409, "Only content that is in review can be approved");
    }
    // Not approved here: the denied attempt is written below, outside this transaction
    if (found.createdBy.equals(req.user._id)) return null;

    found.status = "approved";
    found.reviewedBy = req.user._id;
    found.approvedAt = new Date();
    found.publishDate = req.body.publishDate ?? undefined;
    if (req.body.note)
      await Content.updateOne(
        { _id: found._id },
        {
          $push: {
            reviewComments: { body: req.body.note, by: req.user._id, at: found.approvedAt },
          },
        },
        { session, timestamps: false },
      );
    found.rejection = undefined;
    await found.save({ session });

    await recordAudit({
      actor: req.user,
      action: "content.approved",
      meta: { field: "publishDate", reason: req.body.publishDate ?? "by hand" },
      target: { type: "Content", id: found._id },
      session,
    });
    await tellAuthor({
      content: found,
      type: "content_approved",
      actorId: req.user._id,
      session,
    });
    return found;
  });

  if (!content) {
    try {
      await recordAudit({
        actor: req.user,
        action: "access.denied",
        target: { type: "Content", id: req.params.id },
        result: "denied",
        meta: { reason: "Self-approval" },
      });
    } catch (error) {
      console.error("Failed to record audit event:", error.message);
    }

    throw new AppError(403, "You cannot approve content you created");
  }

  res.json({ status: "success", content: await teamViewOne(content) });
}

// Sends content back to its author with notes. Approved content can be sent back too, until it is
// published: that takes the approval away.
export async function rejectContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await findForChange(req.params.id, session);

    if (!["in_review", "approved"].includes(found.status)) {
      throw new AppError(409, "Only content that is in review or approved can be rejected");
    }

    found.status = "rejected";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.publishDate = undefined;
    found.rejection = { notes: req.body.notes, by: req.user._id, at: new Date() };
    await found.save({ session });

    // The notes are free text, so they are never copied to the audit log
    await recordAudit({
      actor: req.user,
      action: "content.rejected",
      target: { type: "Content", id: found._id },
      session,
    });
    await tellAuthor({
      content: found,
      type: "content_rejected",
      actorId: req.user._id,
      session,
    });
    return found;
  });

  res.json({ status: "success", content: await teamViewOne(content) });
}

export async function publishContent(req, res) {
  const session = await mongoose.startSession();
  let content;
  let problems = [];

  try {
    await session.withTransaction(async () => {
      content = await Content.findById(req.params.id).session(session);

      if (!content) {
        throw new AppError(404, "Content not found");
      }

      if (content.status === "rejected") {
        throw new AppError(409, "Rejected content must be fixed and approved before publishing");
      }
      // "in_review" is here for content approved before the "approved" status existed. Without an
      // approval it is refused below.
      if (!["draft", "in_review", "approved"].includes(content.status)) {
        throw new AppError(409, "Only draft or approved content can be published");
      }

      problems = contentProblems(content, "publish");
      if (problems.length > 0) {
        await recordAudit({
          actor: req.user,
          action: "content.published",
          target: { type: "Content", id: content._id },
          result: "failure",
          session,
        });
        return;
      }
      if (content.status === "approved" || req.user.role === "reviewer" || content.publishDate) {
        const found = publicationBlock(content, await mappingsFor([content], session));
        const block = req.user.role === "reviewer" ? byHand(found) : found;
        if (block) throw new AppError(409, "Publication blocked: " + block);
      } else if (content.status === "in_review" && !content.approvedAt)
        throw new AppError(409, "Review is pending");
      else {
        // Also protect a draft already in progress when its source was withdrawn.
        if (content.previousVersion && (await withdrawn(content.previousVersion, session)))
          throw new AppError(409, "Withdrawn content requires a fresh approval");
        await assertCompetenciesUsable(content);
      }
      // Only one version is live: older published versions of the same content are archived
      const older = await Content.find({
        ...lineageFilter(content.rootId ?? content._id),
        _id: { $ne: content._id },
        status: "published",
      }).session(session);

      for (const previous of older) {
        previous.status = "archived";
        await previous.save({ session });
        await recordAudit({
          actor: req.user,
          action: "content.archived",
          target: { type: "Content", id: previous._id },
          session,
        });
      }

      if (older.some((previous) => previous.hidden)) content.hidden = true;
      content.status = "published";
      content.publishedAt = new Date();
      content.publishedBy = req.user._id;
      await content.save({ session });

      await recordAudit({
        actor: req.user,
        action: "content.published",
        target: { type: "Content", id: content._id },
        session,
      });
      await publishReadyPackages({ content, user: req.user, session });
      await tellAuthor({
        content,
        type: "content_published",
        actorId: req.user._id,
        session,
      });
    });
  } catch (error) {
    if (content)
      await recordAudit({
        actor: req.user,
        action: "content.published",
        result: "failure",
        target: { type: "Content", id: content._id },
      });
    throw error;
  } finally {
    await session.endSession();
  }

  if (problems.length > 0) return notReady(res, problems);

  // After the transaction: what readers may see has changed
  publishedContentCache.clear();

  res.json({ status: "success", content: await teamViewOne(content) });
}
export async function archiveVersion(found, actor, session) {
  found.status = "archived";
  await found.save({ session });
  await recordAudit({
    actor,
    action: "content.archived",
    target: { type: "Content", id: found._id },
    session,
  });
}
/**
 * What goes with published content when it is removed: its newer version still being worked on, or it
 * would come back once approved, and a story's own tasks.
 */
async function goesWith(found, session) {
  const inProgress = await Content.find({
    ...lineageFilter(found.rootId ?? found._id),
    status: { $in: ["draft", "in_review", "approved", "rejected"] },
  }).session(session);
  if (found.type !== "story") return inProgress;
  const stories = [found, ...inProgress].map((item) => item._id);
  const packages = await StoryTask.find({ storyId: { $in: stories } }).session(session);
  const tasks = await Content.find({
    _id: { $in: packages.flatMap((pkg) => [pkg.taskId, pkg.secondTaskId]).filter(Boolean) },
    status: { $ne: "archived" },
  }).session(session);
  return [...inProgress, ...tasks];
}

/** DELETE /content/:id: takes it away from children for good. Published content stays until then. */
export async function archiveContent(req, res) {
  const content = await inTransaction(async (session) => {
    const found = await Content.findById(req.params.id).session(session);

    if (!found) {
      throw new AppError(404, "Content not found");
    }

    if (found.status === "archived") {
      return found;
    }

    const others = found.status === "published" ? await goesWith(found, session) : [];
    for (const item of [found, ...others]) await archiveVersion(item, req.user, session);

    return found;
  });

  publishedContentCache.clear();

  res.json({ status: "success", content });
}
