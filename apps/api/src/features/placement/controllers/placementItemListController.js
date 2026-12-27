import mongoose from "mongoose";
import config from "../../../shared/settings/env.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import PlacementItem, { OPEN_STATUSES } from "../models/PlacementItem.js";
import { PLACEMENT } from "../../content/models/PlanetOrder.js";
import User from "../../accounts/models/User.js";
import { ARABIC } from "../../arabic/services/arabicItems.js";
import { CONTENT_HISTORY_ACTIONS, historyView } from "../../content/services/contentHistory.js";
import { CONTENT_STATUSES } from "../../content/services/reviewRules.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { AYAT } from "../../quran/services/referenceAyat.js";
import {
  currentBank,
  latestRelease,
  problemsOf,
  releaseVersions,
} from "../services/placementBank.js";
import { buildBank } from "../services/placementItems.js";
import { arrange, orderOf } from "../../content/services/planetOrder.js";
import { contentHistoryQuery } from "../../content/validation/contentListValidation.js";
import { listPlacementItemsQuery } from "../validation/placementItemValidation.js";
import { childItem } from "../services/placementSteps.js";
import {
  TARGET,
  plain,
  viewsOf,
  viewOne,
  findVersion,
  itemProblems,
  APPROVAL_MISSING,
  withVersion,
  withoutVersion,
} from "../services/placementItemHelpers.js";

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
