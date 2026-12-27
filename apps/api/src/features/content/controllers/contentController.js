import { arrange, orderOf } from "../services/planetOrder.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { today } from "./reviewOperations.js";
import Content from "../models/Content.js";
import {
  atLevel,
  eligibleForChild,
  familyOnly,
  forAge,
} from "../../tasks/services/contentLinking.js";
import { finishedRoots, rootOf } from "../services/finishedContent.js";
import { playable } from "../services/planetCatalog.js";
import { textsOf } from "../services/contentTexts.js";
import { packageOf } from "./contentTextsController.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { findChildInFamily } from "../../../shared/security/findChildInFamily.js";
import { LEVEL_DOMAINS, childLevel } from "../../progress/services/childLevel.js";
import { contentChildQuery, listContentQuery } from "../validation/contentListValidation.js";
import { publishedContentCache } from "../../../shared/database/readCaches.js";
import {
  CAN_SEE_ALL,
  assertCompetenciesUsable,
  inTransaction,
  teamView,
  teamViewOne,
  withStories,
  EDITABLE,
} from "../services/contentHelpers.js";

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

// Families and teachers read published content, but never who on the team worked on it. The task has
// a day, and nothing holds it back until that day yet, so it is hidden too.
const HIDDEN_FROM_READERS =
  "-material.questions.answer -updatedBy -assignedReviewer -rejection -taskText -mission -taskDate -taskDates -starter -link -daily -arabic.taskText -video.storageKey -publishDate -publishedBy -publishedAt";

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
