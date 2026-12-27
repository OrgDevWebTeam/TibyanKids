// The content team's placement items (docs/contracts/placement-items.md): write, review, publish and
// archive the questions, passages and reading prompt of the placement test. The review is content's
// (docs/contracts/content-review.md), with its statuses and audit events, except that every version
// needs a reviewer's approval before it is published, and nobody approves what they wrote.
//
// Publishing or archiving makes the next release of the bank (src/features/placement/services/placementBank.js), and
// only when the whole bank still works. A test already open keeps the release it started with.
// A release lists its versions in the content admin's order, which the test follows, and leaves out
// those a reviewer turned off (Mousa, 2026-12-27).
import mongoose from "mongoose";
import config from "../../../shared/settings/env.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import PlacementBank from "../models/PlacementBank.js";
import PlacementItem, { OPEN_STATUSES } from "../models/PlacementItem.js";
import PlanetOrder, { PLACEMENT } from "../../content/models/PlanetOrder.js";
import User from "../../accounts/models/User.js";
import { ARABIC } from "../../arabic/services/arabicItems.js";
import { CONTENT_HISTORY_ACTIONS, historyView } from "../../content/services/contentHistory.js";
import { CONTENT_STATUSES } from "../../content/services/reviewRules.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { AYAT } from "../../quran/services/referenceAyat.js";
import {
  currentBank,
  forgetBank,
  latestRelease,
  problemsOf,
  releaseVersions,
} from "../services/placementBank.js";
import { READING_PROMPT_CODE, buildBank, itemIssues } from "../services/placementItems.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { arrange, orderOf } from "../../content/services/planetOrder.js";
import { contentHistoryQuery } from "../../content/validation/contentValidation.js";
import { listPlacementItemsQuery } from "../validation/placementItemValidation.js";
import { childItem } from "./placementController.js";

const TARGET = "PlacementItem";
const DONE = ["published", "archived"];
const EDITABLE = ["draft", "rejected"];

const audit = ({ actor, action, id, session, meta, result }) =>
  recordAudit({ actor, action, target: { type: TARGET, id }, session, meta, result });

// --- Reading -----------------------------------------------------------------------------------------

const person = (names, id) =>
  id && names.has(String(id)) ? { id, name: names.get(String(id)) } : null;

/** The names of everyone a list of versions mentions: never their email. */
async function namesOf(versions) {
  const ids = versions.flatMap((version) =>
    [
      version.createdBy,
      version.updatedBy,
      version.reviewedBy,
      version.publishedBy,
      version.rejection?.by,
    ].filter(Boolean),
  );
  const users = await User.find({ _id: { $in: ids } })
    .select("name")
    .lean();
  return new Map(users.map(({ _id, name }) => [String(_id), name]));
}

/** One version as the content team sees it. Built field by field. */
function itemView(version, names) {
  return {
    id: version._id,
    code: version.code,
    type: version.type,
    version: version.version,
    status: version.status,
    track: version.track ?? null,
    kind: version.kind ?? null,
    step: version.step ?? null,
    difficulty: version.difficulty ?? null,
    ageBands: version.ageBands ?? [],
    ayat: (version.ayat ?? []).map(({ surah, ayah }) => ({ surah, ayah })),
    body: version.body,
    rootId: version.rootId,
    previousVersion: version.previousVersion ?? null,
    // An approval in the app, by a reviewer's account
    approval: version.reviewedBy
      ? {
          by: person(names, version.reviewedBy),
          at: version.approvedAt ?? null,
          note: version.approvalNote ?? null,
        }
      : null,
    // An approval given outside the app, by someone with no account
    signOff: version.signOff
      ? {
          by: version.signOff.by,
          method: version.signOff.method,
          recordedBy: version.signOff.recordedBy,
          date: version.signOff.date,
        }
      : null,
    rejection: version.rejection
      ? {
          notes: version.rejection.notes,
          by: person(names, version.rejection.by),
          at: version.rejection.at,
        }
      : null,
    createdBy: person(names, version.createdBy),
    updatedBy: person(names, version.updatedBy),
    publishedBy: person(names, version.publishedBy),
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
    submittedAt: version.submittedAt ?? null,
    publishedAt: version.publishedAt ?? null,
    archivedAt: version.archivedAt ?? null,
  };
}

const plain = (version) => (version.toObject ? version.toObject() : version);

async function viewsOf(versions) {
  const list = versions.map(plain);
  const names = await namesOf(list);
  return list.map((version) => itemView(version, names));
}

const viewOne = async (version) => (await viewsOf([version]))[0];

/** The version in the URL, or a 404. */
async function findVersion(id, session = null) {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "Placement item not found");
  const found = await PlacementItem.findById(String(id)).session(session);
  if (!found) throw new AppError(404, "Placement item not found");
  return found;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * GET /placement-items: one row for each item, showing the version being worked on, else the
 * published one, else (status=archived) its last version. `published` and `working` point to both.
 */
export async function listPlacementItems(req, res) {
  const query = listPlacementItemsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { type, track, step, difficulty, ageBand, status, q } = query.data;

  const filter = {};
  if (type) filter.type = type;
  if (track) filter.track = track;
  if (step) filter.step = step;
  if (difficulty) filter.difficulty = difficulty;
  if (ageBand) filter.ageBands = ageBand;
  if (q) filter.code = { $regex: escapeRegex(q.toUpperCase()) };

  const versions = await PlacementItem.find(filter).sort({ code: 1, version: -1 }).lean();
  const lineages = new Map();
  for (const version of versions) {
    const key = String(version.rootId);
    if (!lineages.has(key)) lineages.set(key, []);
    lineages.get(key).push(version);
  }

  let rows = [];
  for (const lineage of lineages.values()) {
    const working = lineage.find((version) => OPEN_STATUSES.includes(version.status));
    const live = lineage.find((version) => version.status === "published");
    const statuses = [working?.status, live?.status].filter(Boolean);
    const shown = status
      ? status === "archived"
        ? !statuses.length
        : statuses.includes(status)
      : statuses.length > 0;
    if (shown) rows.push({ version: working ?? live ?? lineage[0], working, live });
  }
  // In the content admin's order; what it does not name stays after it, by code
  rows = arrange(rows, await orderOf(PLACEMENT), ({ version }) => version.code);

  const views = await viewsOf(rows.map(({ version }) => version));
  res.json({
    status: "success",
    items: rows.map(({ working, live }, i) => ({
      ...views[i],
      published: live ? { id: live._id, version: live.version } : null,
      // Whether children get the published version: a reviewer may turn it off (Taxonomy's switch)
      active: live ? !live.inactive : null,
      working: working
        ? { id: working._id, version: working.version, status: working.status }
        : null,
    })),
  });
}

/** GET /placement-items/health: what stops the bank children get now, and the versions by status. */
export async function getPlacementHealth(req, res) {
  await currentBank(); // makes the seed when there is no release yet
  const release = await latestRelease();
  const versions = await releaseVersions(release);
  const counted = await PlacementItem.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
  const count = new Map(counted.map(({ _id, n }) => [_id, n]));

  res.json({
    status: "success",
    release: {
      id: release._id,
      number: release.number,
      reason: release.reason,
      createdAt: release.createdAt,
      items: versions.length,
    },
    problems: problemsOf(versions),
    counts: Object.fromEntries(CONTENT_STATUSES.map((one) => [one, count.get(one) ?? 0])),
  });
}

/**
 * GET /placement-items/ayat: the ayat an item can use, with their words, and the items that use each
 * one. The text is shown to choose from: it is never saved with an item.
 */
export async function listPlacementAyat(req, res) {
  const using = await PlacementItem.find({
    status: { $in: [...OPEN_STATUSES, "published"] },
    "ayat.0": { $exists: true },
  })
    .select("code type status ayat")
    .lean();

  res.json({
    status: "success",
    ayat: AYAT.map((ayah) => ({
      surah: ayah.surah,
      ayah: ayah.ayah,
      surahName: { ar: ayah.surahNameAr, en: ayah.surahNameEn },
      text: ayah.text,
      words: ayah.words.map(({ position, text }) => ({ position, text })),
      usedBy: using
        .filter(({ ayat }) =>
          ayat.some((one) => one.surah === ayah.surah && one.ayah === ayah.ayah),
        )
        .map(({ _id, code, type, status }) => ({ id: _id, code, type, status })),
    })),
  });
}

/** GET /placement-items/letters: the letters a listening question can play. */
export function listPlacementLetters(req, res) {
  res.json({
    status: "success",
    // Without them (LETTER_AUDIO_DIR), children are given no listening question
    recordings: Boolean(config.letterAudioDir),
    letters: ARABIC.letters.map(({ code, letter, name, audio }) => ({
      code,
      letter,
      name,
      hasAudio: Boolean(audio),
    })),
  });
}

export async function getPlacementItem(req, res) {
  const found = await findVersion(req.params.id);
  res.json({ status: "success", item: await viewOne(found) });
}

/** GET /placement-items/:id/versions: every version of the item, the newest first. */
export async function listPlacementItemVersions(req, res) {
  const found = await findVersion(req.params.id);
  const versions = await PlacementItem.find({ rootId: found.rootId }).sort({ version: -1 }).lean();
  res.json({ status: "success", versions: await viewsOf(versions) });
}

const HISTORY_PAGE_SIZE = 50;

/** GET /placement-items/:id/history: what the team did to the item, in all its versions. */
export async function listPlacementItemHistory(req, res) {
  const query = contentHistoryQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const found = await findVersion(req.params.id);
  const versions = await PlacementItem.find({ rootId: found.rootId }).select("version").lean();
  const filter = {
    targetType: TARGET,
    targetId: { $in: versions.map(({ _id }) => _id) },
    action: { $in: CONTENT_HISTORY_ACTIONS },
    result: "success",
  };
  const { before } = query.data;
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(String(before)) };

  const events = await AuditEvent.find(filter)
    .sort({ _id: -1 })
    .limit(HISTORY_PAGE_SIZE + 1)
    .lean();
  const page = events.slice(0, HISTORY_PAGE_SIZE);
  const actors = await User.find({ _id: { $in: page.map(({ actorId }) => actorId) } })
    .select("name")
    .lean();

  res.json({
    status: "success",
    events: historyView({ events: page, versions, actors }),
    next: events.length > HISTORY_PAGE_SIZE ? page.at(-1)._id : null,
  });
}

/**
 * GET /placement-items/:id/preview: the item exactly as the child's app gets it (placementController.js),
 * with its choices in the order written. A passage, or the reading prompt, is shown ayah by ayah.
 */
export async function previewPlacementItem(req, res) {
  const found = plain(await findVersion(req.params.id));
  if (found.type === "question") {
    return res.json({
      status: "success",
      preview: [childItem({ code: found.code, ...found.body })],
    });
  }

  const bank = await currentBank();
  const [shownPassage] = bank.passages;
  const passage =
    found.type === "passage"
      ? { code: found.code, ...found.body }
      : {
          code: shownPassage.code,
          surah: shownPassage.ayat[0].ayah.surah,
          ayat: shownPassage.ayat.map(({ ayah }) => ayah.ayah),
        };
  const readingPrompt = found.type === "reading_prompt" ? found.body : bank.readingPrompt;
  const shown = buildBank({ readingPrompt, items: [], passages: [passage] });
  res.json({ status: "success", preview: shown.passages[0].ayat.map((item) => childItem(item)) });
}

// --- What stops it -----------------------------------------------------------------------------------

const itemProblems = ({ type, code, body }) =>
  itemIssues(type, code, body).map(({ path, message }) => ({
    code: "item_invalid",
    field: ["body", ...path].join("."),
    message,
  }));

const APPROVAL_MISSING = {
  code: "approval_missing",
  field: null,
  message: "A reviewer must approve it first",
};

/** The release's versions with this one in place of the published version of its code. */
function withVersion(versions, version) {
  const next = [...versions];
  const at = next.findIndex(({ code }) => code === version.code);
  if (at < 0) next.push(plain(version));
  else next[at] = plain(version);
  return next;
}

const withoutVersion = (versions, version) =>
  versions.filter(({ _id }) => !_id.equals(version._id));

/**
 * GET /placement-items/:id/problems: what stops submitting and publishing this version, or archiving
 * the published one, the whole bank included. Empty lists mean it can go on.
 */
export async function getPlacementItemProblems(req, res) {
  const found = await findVersion(req.params.id);
  const release = await latestRelease();
  const versions = release ? await releaseVersions(release) : [];
  let submit = [];
  let publish = [];
  let archive = [];

  if (found.status === "published") {
    archive = problemsOf(withoutVersion(versions, found));
  } else if (found.status !== "archived") {
    submit = itemProblems(found);
    publish = [
      ...(found.status === "approved" ? [] : [APPROVAL_MISSING]),
      ...problemsOf(withVersion(versions, found)),
    ];
  }
  res.json({ status: "success", submit, publish, archive });
}

const notReady = (res, message, problems) =>
  res.status(409).json({ status: "fail", message, problems });

/** A unique index refused it: someone did the same at the same moment. */
async function sameMoment(work) {
  try {
    return await work();
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "Someone changed the placement bank at the same moment: try again");
    }
    throw error;
  }
}

// --- Writing -----------------------------------------------------------------------------------------

const bodyIssues = (issues) =>
  issues.map(({ path, message }) => ({ path: ["body", ...path], message }));

/** The fields of the body an edit changed: their names, never their values. */
function changedFields(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

/** POST /placement-items: a new item, as a draft. Its code was never used by another item. */
export async function createPlacementItem(req, res) {
  const { type, code, body } = req.body;
  if ((type === "reading_prompt") !== (code === READING_PROMPT_CODE)) {
    return invalidInput(res, [
      {
        path: ["code"],
        message: `The reading prompt, and only it, has the code ${READING_PROMPT_CODE}`,
      },
    ]);
  }
  const issues = itemIssues(type, code, body);
  if (issues.length) return invalidInput(res, bodyIssues(issues));

  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      if (await PlacementItem.exists({ code: { $eq: code } }).session(session)) {
        throw new AppError(409, "Another placement item has this code: a code is never used twice");
      }
      const [created] = await PlacementItem.create(
        [
          {
            type,
            code,
            body,
            status: "draft",
            createdBy: req.user._id,
            updatedBy: req.user._id,
            authors: [req.user._id],
          },
        ],
        { session },
      );
      await audit({ actor: req.user, action: "content.created", id: created._id, session });
      return created;
    }),
  );
  res.status(201).json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id: a draft's or a rejected version's new body. */
export async function updatePlacementItem(req, res) {
  const { body } = req.body;
  let issues = [];
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (DONE.includes(found.status)) {
      throw new AppError(409, "A published version cannot be changed: make a new version");
    }
    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Take it back from the review before you change it");
    }
    issues = itemIssues(found.type, found.code, body);
    if (issues.length) return null;

    const fields = changedFields(found.body, body);
    found.body = body;
    found.markModified("body");
    found.updatedBy = req.user._id;
    found.authors.addToSet(req.user._id);
    await found.save({ session });
    await audit({
      actor: req.user,
      action: "content.updated",
      id: found._id,
      session,
      ...(fields.length && { meta: { field: fields.join(",").slice(0, 200) } }),
    });
    return found;
  });
  if (!item) return invalidInput(res, bodyIssues(issues));
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * POST /placement-items/:id/versions: a new draft made from the published version, which stays as it
 * is. One version of an item is worked on at a time.
 */
export async function createPlacementItemVersion(req, res) {
  let working = null;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      const found = await findVersion(req.params.id, session);
      if (found.status !== "published") {
        throw new AppError(409, "Only the published version can have a new version");
      }
      working = await PlacementItem.findOne({ rootId: found.rootId, open: true }).session(session);
      if (working) return null;

      const last = await PlacementItem.findOne({ rootId: found.rootId })
        .sort({ version: -1 })
        .session(session);
      const [created] = await PlacementItem.create(
        [
          {
            type: found.type,
            code: found.code,
            body: structuredClone(plain(found).body),
            status: "draft",
            version: last.version + 1,
            rootId: found.rootId,
            previousVersion: found._id,
            createdBy: req.user._id,
            updatedBy: req.user._id,
            authors: [req.user._id],
          },
        ],
        { session },
      );
      await audit({
        actor: req.user,
        action: "content.version_created",
        id: created._id,
        session,
      });
      return created;
    }),
  );
  if (!item) {
    return res.status(409).json({
      status: "fail",
      message: "This item already has a version being worked on",
      working: { id: working._id, version: working.version, status: working.status },
    });
  }
  res.status(201).json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id/submit-review: a draft, or a fixed rejected version, to a reviewer. */
export async function submitPlacementItem(req, res) {
  let problems = [];
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (!EDITABLE.includes(found.status)) {
      throw new AppError(409, "Only a draft or a rejected version can be sent to review");
    }
    problems = itemProblems(found);
    if (problems.length) return null;

    found.status = "in_review";
    found.submittedAt = new Date();
    await found.save({ session });
    await audit({ actor: req.user, action: "content.submitted", id: found._id, session });
    return found;
  });
  if (!item) return notReady(res, "The placement item is not ready yet", problems);
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * PATCH /placement-items/:id/withdraw: what is in review or approved becomes a draft again, without
 * its approval, so nothing a reviewer did not read is published.
 */
export async function withdrawPlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (DONE.includes(found.status)) {
      throw new AppError(409, "A published or archived version cannot be taken back");
    }
    if (EDITABLE.includes(found.status)) return found;

    found.status = "draft";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.approvalNote = undefined;
    found.submittedAt = undefined;
    await found.save({ session });
    await audit({
      actor: req.user,
      action: "content.updated",
      id: found._id,
      session,
      meta: { reason: "withdrawn" },
    });
    return found;
  });
  res.json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id/approve: a reviewer approves a version they did not write. */
export async function approvePlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (found.status !== "in_review") {
      throw new AppError(409, "Only a version in review can be approved");
    }
    const wrote = [found.createdBy, ...found.authors].some((id) => id?.equals(req.user._id));
    // Refused below, outside this transaction, so the denied attempt is recorded
    if (wrote) return null;

    found.status = "approved";
    found.reviewedBy = req.user._id;
    found.approvedAt = new Date();
    found.approvalNote = req.body.note || undefined;
    found.rejection = undefined;
    await found.save({ session });
    await audit({ actor: req.user, action: "content.approved", id: found._id, session });
    return found;
  });

  if (!item) {
    try {
      await audit({
        actor: req.user,
        action: "access.denied",
        id: req.params.id,
        result: "denied",
        meta: { reason: "Self-approval" },
      });
    } catch (error) {
      console.error("Failed to record audit event:", error.message);
    }
    throw new AppError(403, "You cannot approve a placement item you wrote");
  }
  res.json({ status: "success", item: await viewOne(item) });
}

/** PATCH /placement-items/:id/reject: back to its authors with notes, until it is published. */
export async function rejectPlacementItem(req, res) {
  const item = await inTransaction(async (session) => {
    const found = await findVersion(req.params.id, session);
    if (!["in_review", "approved"].includes(found.status)) {
      throw new AppError(409, "Only a version in review or approved can be rejected");
    }
    found.status = "rejected";
    found.reviewedBy = undefined;
    found.approvedAt = undefined;
    found.approvalNote = undefined;
    found.rejection = { notes: req.body.notes, by: req.user._id, at: new Date() };
    await found.save({ session });
    // The notes are free text, so they are never copied to the audit log
    await audit({ actor: req.user, action: "content.rejected", id: found._id, session });
    return found;
  });
  res.json({ status: "success", item: await viewOne(item) });
}

/** These versions in the content admin's order (PUT /placement-items/order). */
const inOrder = async (versions) => arrange(versions, await orderOf(PLACEMENT), ({ code }) => code);

/** The next release of the bank, made of these versions, in the content admin's order. */
const nextRelease = async (release, versions, reason, actor, session) =>
  PlacementBank.create(
    [
      {
        number: release.number + 1,
        items: (await inOrder(versions)).map(({ _id }) => _id),
        reason,
        createdBy: actor._id,
      },
    ],
    { session },
  );

/**
 * An older version's new status. Written without checking its body again: it is what children were
 * given, and the checks may have grown since.
 */
async function retire(version, actor, session) {
  await PlacementItem.updateOne(
    { _id: version._id },
    { $set: { status: "archived", archivedAt: new Date() }, $unset: { open: 1 } },
    { session },
  );
  await audit({ actor, action: "content.archived", id: version._id, session });
}

/**
 * PATCH /placement-items/:id/publish: an approved version goes to children. Its code's published
 * version is archived, and the next release is made, but only when the whole bank still works.
 */
export async function publishPlacementItem(req, res) {
  let problems = [];
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      const found = await findVersion(req.params.id, session);
      if (DONE.includes(found.status)) {
        throw new AppError(409, "This version was already published");
      }
      if (found.status !== "approved") problems = [APPROVAL_MISSING];
      else {
        const release = await latestRelease(session);
        const versions = await releaseVersions(release, session);
        // A turned-off code stays off with its new version, out of the bank
        const older = await PlacementItem.findOne({
          code: found.code,
          status: "published",
        }).session(session);
        const next = older?.inactive ? versions : withVersion(versions, found);
        problems = problemsOf(next);
        if (!problems.length) {
          if (older) await retire(older, req.user, session);
          if (older?.inactive) found.inactive = true;
          found.status = "published";
          found.publishedAt = new Date();
          found.publishedBy = req.user._id;
          await found.save({ session });
          await nextRelease(release, next, "publish", req.user, session);
          await audit({ actor: req.user, action: "content.published", id: found._id, session });
          return found;
        }
      }
      await audit({
        actor: req.user,
        action: "content.published",
        id: found._id,
        session,
        result: "failure",
      });
      return null;
    }),
  );
  if (!item) return notReady(res, "The placement item cannot be published", problems);

  forgetBank();
  res.json({ status: "success", item: await viewOne(item) });
}

/**
 * DELETE /placement-items/:id: archives the version; nothing is ever deleted. A published version is
 * taken from the bank, with its version being worked on, only when the bank still works without it.
 */
export async function archivePlacementItem(req, res) {
  let problems = [];
  let changedBank = false;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      changedBank = false;
      const found = await findVersion(req.params.id, session);
      if (found.status === "archived") return found;

      if (found.status !== "published") {
        await retire(found, req.user, session);
        return found;
      }

      const release = await latestRelease(session);
      const versions = await releaseVersions(release, session);
      const next = withoutVersion(versions, found);
      problems = problemsOf(next);
      if (problems.length) {
        await audit({
          actor: req.user,
          action: "content.archived",
          id: found._id,
          session,
          result: "failure",
        });
        return null;
      }

      const working = await PlacementItem.find({ rootId: found.rootId, open: true }).session(
        session,
      );
      for (const version of [found, ...working]) await retire(version, req.user, session);
      // A turned-off version is not in the bank: nothing changes there
      if (!found.inactive) {
        await nextRelease(release, next, "archive", req.user, session);
        changedBank = true;
      }
      return found;
    }),
  );
  if (!item) return notReady(res, "Archiving it would break the placement test", problems);
  if (changedBank) forgetBank();

  res.json({ status: "success", item: await viewOne(await PlacementItem.findById(item._id)) });
}

// --- The order and the switch (Mousa, 2026-12-27) ----------------------------------------------------

/**
 * PUT /placement-items/order: the content admin's order of the codes, as on the Quran planet. In each
 * step the test asks the first question it may in this order (placementFlow.js). The next release
 * follows it at once; codes it does not name stay after it.
 */
export async function savePlacementOrder(req, res) {
  const { codes } = req.body;
  let changedBank = false;
  let saved;
  await sameMoment(() =>
    inTransaction(async (session) => {
      changedBank = false;
      saved = await PlanetOrder.findOneAndUpdate(
        { planet: PLACEMENT },
        { $set: { items: codes, updatedBy: req.user._id } },
        { upsert: true, returnDocument: "after", session },
      );
      const release = await latestRelease(session);
      if (!release) return;
      const versions = await releaseVersions(release, session);
      const ordered = arrange(versions, codes, ({ code }) => code);
      if (ordered.every((version, at) => version._id.equals(versions[at]._id))) return;
      await PlacementBank.create(
        [
          {
            number: release.number + 1,
            items: ordered.map(({ _id }) => _id),
            reason: "order",
            createdBy: req.user._id,
          },
        ],
        { session },
      );
      changedBank = true;
    }),
  );
  await recordAudit({
    actor: req.user,
    action: "planet_order.saved",
    target: { type: "PlanetOrder", id: saved._id },
    meta: { field: PLACEMENT, reason: `${codes.length} items` },
  });
  if (changedBank) forgetBank();
  res.json({ status: "success", codes });
}

/**
 * PATCH /placement-items/:id/active: a reviewer turns a published version off or on, as Taxonomy's
 * switch. Off, it stays published but leaves the bank children get; it is refused when the bank
 * would stop working without it (a step with too few questions for an age band).
 */
export async function setPlacementItemActive(req, res) {
  const { active } = req.body;
  let problems = [];
  let changedBank = false;
  const item = await sameMoment(() =>
    inTransaction(async (session) => {
      problems = [];
      changedBank = false;
      const found = await findVersion(req.params.id, session);
      if (found.status !== "published") {
        throw new AppError(409, "Only a published version can be turned on or off");
      }
      if (active === !found.inactive) return found;
      const release = await latestRelease(session);
      const versions = await releaseVersions(release, session);
      const next = active ? withVersion(versions, found) : withoutVersion(versions, found);
      problems = problemsOf(next);
      if (problems.length) {
        await audit({
          actor: req.user,
          action: "content.updated",
          id: found._id,
          session,
          meta: { field: "inactive", reason: active ? "activated" : "deactivated" },
          result: "failure",
        });
        return null;
      }
      if (active) found.inactive = undefined;
      else found.inactive = true;
      await found.save({ session });
      await nextRelease(release, next, active ? "activate" : "deactivate", req.user, session);
      await audit({
        actor: req.user,
        action: "content.updated",
        id: found._id,
        session,
        meta: { field: "inactive", reason: active ? "activated" : "deactivated" },
      });
      changedBank = true;
      return found;
    }),
  );
  if (!item) return notReady(res, "Turning it off would break the placement test", problems);
  if (changedBank) forgetBank();
  res.json({ status: "success", item: { ...(await viewOne(item)), active: !item.inactive } });
}
