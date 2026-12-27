import mongoose from "mongoose";
import { limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import config from "../../../shared/settings/env.js";
import Assessment from "../models/Assessment.js";
import Child from "../../children/models/Child.js";
import AppError from "../../../shared/AppError.js";
import { activeChild } from "../../../shared/security/findMyChild.js";
import { recordAssessmentEvidence } from "../../progress/services/growthService.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";
import { levelOf, setStartingLevel } from "../../progress/services/childLevel.js";
import {
  MAX_READS,
  READ_SECONDS,
  UNCLEAR_BEFORE_WITHOUT_MIC,
  arabicLevel,
  circleScore,
  nextItem,
  quranLevel,
  shuffled,
} from "./placementFlow.js";
import { bankFor, findItem, forChild } from "./placementItems.js";
import { PLACEMENT_TRACKS } from "./placementFile.js";
import { bankOf } from "./placementBank.js";
import { letterAudioUrl } from "../../arabic/controllers/arabicTodayController.js";

export const TRACKS = Object.keys(PLACEMENT_TRACKS);
export const LABELS = { arabic: "Arabic", quran: "Quran" };

// --- Between the database and the rules -----------------------------------------------------------

/** The saved items as the rules read them. An item is done once it has answeredAt. */
export const askedOf = (bank, assessment) =>
  assessment.items.map((saved) => ({
    item: findItem(bank, saved.itemCode),
    done: Boolean(saved.answeredAt),
    correct: saved.correct,
    reads: saved.reads ?? 0,
    decision: saved.decision,
    wordErrors: saved.wordErrors,
    haraka: saved.haraka,
    qalqala: saved.qalqala,
    unclear: saved.unclear,
    timeouts: saved.timeouts,
    aiFailures: saved.aiFailures,
    lastReason: saved.lastReason,
  }));

/** The next item to save on the test, with its choices shuffled for this child; null at the end. */
export function drawNext(bank, { track, firstAyahOnly }, child, asked) {
  const drawn = bankFor(bank, track, child.ageBand, { canListen: Boolean(config.letterAudioDir) });
  const item = nextItem({ track, asked, firstAyahOnly }, drawn);
  if (!item) return null;
  return {
    itemCode: item.code,
    answeredAt: null,
    ...(item.choices
      ? {
          choiceOrder: shuffled(
            item.choices.map(({ id }) => id),
            Math.random,
          ),
        }
      : { reads: 0 }),
  };
}

/**
 * An item as the child's app gets it. saved: what the test saved of it, with the order of its
 * choices and how many times it was read. The content team's preview shows the same.
 */
export function childItem(item, saved = {}) {
  const audioUrl =
    item.letterAudio && letterAudioUrl({ code: item.letterAudio.code }, item.letterAudio.kind);
  return {
    ...forChild(item, { choiceOrder: saved.choiceOrder, audioUrl }),
    // Something read aloud: the time for it, whether this is the second reading, why the last
    // recording was not a reading, and whether the child may go on without the microphone
    ...(READ_SECONDS[item.kind] && {
      seconds: READ_SECONDS[item.kind],
      readAgain: saved.reads > 0 && saved.reads < MAX_READS,
      unclear: saved.lastReason ? { reason: saved.lastReason, count: saved.unclear ?? 0 } : null,
      offerWithoutMicrophone: (saved.unclear ?? 0) >= UNCLEAR_BEFORE_WITHOUT_MIC,
    }),
  };
}

// What the app shows while the test is open: the one open item. notice: a line about the item just
// closed, "not_checked" when the AI service could not check it.
export function openView(bank, assessment, notice = null) {
  const saved = assessment.items.find(({ answeredAt }) => !answeredAt);
  return {
    id: assessment._id,
    track: assessment.domain,
    status: assessment.status,
    item: childItem(findItem(bank, saved.itemCode), saved),
    ...(notice ? { notice } : {}),
  };
}

// --- The test's state -----------------------------------------------------------------------------

export const inPlan = async (child) => (await limitsOfFamily(child.familyId)).placementTest;
export async function assertInPlan(child) {
  if (!(await inPlan(child))) throw overLimit("The family's plan has no placement test");
}

/** A teacher confirmed the level of this track: no test sets it any more. */
export const isConfirmed = (child, track) =>
  Boolean(track === "quran" ? child.quranLevelConfirmedAt : child.arabicLevelConfirmedAt);

/** The parts the child still has to take, in order. A level the teacher confirmed needs no part. */
export async function partsLeft(child) {
  const done = await Assessment.distinct("domain", {
    childId: child._id,
    kind: "baseline",
    status: "completed",
  });
  return TRACKS.filter((track) => !done.includes(track) && !isConfirmed(child, track));
}

/** The child's open test in the URL, with the checks every answer and reading needs. */
export async function openPlacement(req) {
  const child = await activeChild(req);
  await assertInPlan(child);
  const { assessmentId } = req.params;
  if (!mongoose.isValidObjectId(assessmentId)) throw new AppError(404, "Placement not found");

  const assessment = await Assessment.findOne({
    _id: { $eq: String(assessmentId) },
    childId: child._id,
    kind: "baseline",
    domain: { $in: TRACKS },
  });
  if (!assessment) throw new AppError(404, "Placement not found");
  if (isConfirmed(child, assessment.domain)) {
    throw new AppError(
      409,
      `${LABELS[assessment.domain]} level changes require teacher confirmation`,
    );
  }
  if (assessment.status !== "in_progress") {
    throw new AppError(409, "This placement is already finished");
  }
  // A test from before placement v2: the app starts it again (POST /placement)
  const bank = await bankOf(assessment);
  if (!assessment.items.every(({ itemCode }) => findItem(bank, itemCode))) {
    throw new AppError(409, "This placement has to start again");
  }
  return { child, assessment, bank };
}

/**
 * The place of the item in the test and whether it is the open one. An item the test did not ask is
 * refused; one already answered is a request sent twice, and gets the open item back.
 */
export function placeOf(assessment, code) {
  const index = assessment.items.findIndex(({ itemCode }) => itemCode === code);
  if (index < 0) throw new AppError(400, "This item was not asked");
  return { index, isOpen: !assessment.items[index].answeredAt };
}

/** The open item again, for a request already counted. */
export async function sendCurrent(res, bank, assessmentId) {
  const now = await Assessment.findById(assessmentId);
  if (now?.status !== "in_progress") throw new AppError(409, "This placement is already finished");
  return res.status(200).json({ status: "success", placement: openView(bank, now) });
}

// What a request saw of an item, which the save asks to be unchanged. A field the item never had is
// matched by null, so a test from before the field still saves.
const UNCHANGED = ["answeredAt", "reads", "unclear", "timeouts", "aiFailures"];

/**
 * The item at `index` still has these values. Compared in $expr: a filter such as
 * { "items.2.unclear": null } would also read "2" as a field of every item, which none has, so it
 * would match null whatever the item holds.
 */
const stillAsRead = (index, before) => ({
  $expr: {
    $let: {
      vars: { item: { $arrayElemAt: ["$items", index] } },
      in: {
        $and: UNCHANGED.map((field) => ({
          $eq: [{ $ifNull: [`$$item.${field}`, null] }, before[field] ?? null],
        })),
      },
    },
  },
});

/**
 * Saves what came of the item at `index`, and the next item with it, or the level at the end. One
 * step that only works while the item is as it was read, its counts included, so two requests sent
 * at the same moment cannot both count. notice: for the next item's view (openView).
 */
export async function goOn(res, { child, assessment, bank }, index, outcome, notice = null) {
  const before = assessment.items[index];
  const items = assessment.items.map((item) => item.toObject());
  Object.assign(items[index], outcome);

  const track = assessment.domain;
  const { firstAyahOnly } = assessment;
  const asked = askedOf(bank, { items });
  const next = items[index].answeredAt
    ? drawNext(bank, { track, firstAyahOnly }, child, asked)
    : null;
  if (next) items.push(next);

  const over = Boolean(items[index].answeredAt) && !next;
  const placed = over
    ? track === "quran"
      ? quranLevel(asked)
      : { level: arabicLevel(asked) }
    : null;

  const saved = await Assessment.findOneAndUpdate(
    {
      _id: assessment._id,
      status: "in_progress",
      items: { $size: assessment.items.length },
      ...stillAsRead(index, before),
    },
    {
      $set: {
        items,
        ...(placed && {
          ...placed,
          score: circleScore(track, asked),
          status: "completed",
          completedAt: new Date(),
        }),
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!saved) return sendCurrent(res, bank, assessment._id);
  if (!placed) {
    return res
      .status(200)
      .json({ status: "success", placement: openView(bank, saved, next && notice) });
  }
  return finish(res, child, saved);
}

/** The part is over: the track's level is saved on the child, and the test says what comes next. */
async function finish(res, child, finished) {
  const track = finished.domain;
  await Child.updateOne(
    { _id: child._id, ...(track === "quran" ? { quranLevelConfirmedAt: null } : {}) },
    { $set: { [PLACEMENT_TRACKS[track]]: finished.level } },
  );
  // The first level of the planets, from both tests (src/features/progress/services/childLevel.js)
  await setStartingLevel(child._id);
  await refreshLearnerProfile(child._id);

  // Evidence for the Growth Map, as when an assessment is saved. It must not undo the placement.
  try {
    await recordAssessmentEvidence(finished);
  } catch (error) {
    console.error(`Growth evidence failed for assessment ${finished._id}: ${error.message}`);
  }

  const now = await Child.findById(child._id);
  const [next = null] = await partsLeft(now);
  res.status(200).json({
    status: "success",
    placement: {
      id: finished._id,
      track,
      status: finished.status,
      // The part that follows, or the child's one level by name when the test is over
      next,
      ...(next ? {} : { level: levelOf(now) }),
    },
    reward: await rewardJustNow(child),
  });
}
