// The placement test (BE-05, docs/ai/placement-test-design.md): an Arabic part, then a Quran part,
// each one baseline Assessment. The API leads it: it draws the items, gives the child one at a time,
// and says the next one after each answer or reading. The browser never gets an answer, a rule, or a
// level before the end. The rules are in features/placement/services/placementFlow.js; this file saves what they say.
//
// Something read aloud goes to the AI service with an id made of the assessment and the item. Only
// the decision and the counts are saved: never the audio, nor what was said.
//
// The items come from a release of the bank (features/placement/services/placementBank.js). A test is pinned to the
// release it started with, so the content team's changes never reach a test already open.
//
// The test is part of the plans whose `placementTest` is on (every paid one at first). On the others
// the child starts as a beginner (features/progress/services/tracks.js), and the test comes once the plan has it.
import mongoose from "mongoose";
import { limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import config from "../../../shared/settings/env.js";
import Assessment from "../models/Assessment.js";
import Child from "../../children/models/Child.js";
import AppError from "../../../shared/AppError.js";
import { activeChild, findMyChild } from "../../../shared/security/findMyChild.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { recordAssessmentEvidence } from "../../progress/services/growthService.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";
import { levelOf, setStartingLevel } from "../../progress/services/childLevel.js";
import { recitationLevelFor } from "../../quran/services/quranPlan.js";
import {
  MAX_READS,
  READ_SECONDS,
  UNCLEAR_BEFORE_WITHOUT_MIC,
  afterReading,
  arabicLevel,
  circleScore,
  nextItem,
  quranLevel,
  readOutcome,
  shuffled,
} from "../services/placementFlow.js";
import { PLACEMENT_TRACKS, bankFor, findItem, forChild } from "../services/placementItems.js";
import { bankOf, currentBank } from "../services/placementBank.js";
import { letterAudioUrl } from "../../arabic/controllers/arabicController.js";

const TRACKS = Object.keys(PLACEMENT_TRACKS);
const LABELS = { arabic: "Arabic", quran: "Quran" };

// A placement is a baseline Assessment whose domain is the track
const placementOf = (childId, track) => ({ childId, domain: track, kind: "baseline" });

// --- Between the database and the rules -----------------------------------------------------------

/** The saved items as the rules read them. An item is done once it has answeredAt. */
const askedOf = (bank, assessment) =>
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
function drawNext(bank, { track, firstAyahOnly }, child, asked) {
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
function openView(bank, assessment, notice = null) {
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

const inPlan = async (child) => (await limitsOfFamily(child.familyId)).placementTest;
async function assertInPlan(child) {
  if (!(await inPlan(child))) throw overLimit("The family's plan has no placement test");
}

/** A teacher confirmed the level of this track: no test sets it any more. */
const isConfirmed = (child, track) =>
  Boolean(track === "quran" ? child.quranLevelConfirmedAt : child.arabicLevelConfirmedAt);

/** The parts the child still has to take, in order. A level the teacher confirmed needs no part. */
async function partsLeft(child) {
  const done = await Assessment.distinct("domain", {
    childId: child._id,
    kind: "baseline",
    status: "completed",
  });
  return TRACKS.filter((track) => !done.includes(track) && !isConfirmed(child, track));
}

/**
 * Where the child stands in each track. The levels come once no part is left. On a plan without the
 * test, only the tracks already tested: there is nothing to take.
 */
export async function getPlacements(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  const found = await Assessment.find({
    childId: child._id,
    kind: "baseline",
    domain: { $in: TRACKS },
    status: { $in: ["in_progress", "completed"] },
  }).lean();
  const testing = await inPlan(child);
  const over = !testing || !(await partsLeft(child)).length;

  const all = TRACKS.map((track) => {
    const done = found.find((a) => a.domain === track && a.status === "completed");
    if (done) {
      return {
        id: done._id,
        track,
        status: "completed",
        completedAt: done.completedAt,
        ...(over ? { level: done.level } : {}),
      };
    }
    const open = found.find((a) => a.domain === track && a.status === "in_progress");
    return open ? { id: open._id, track, status: "in_progress" } : { track, status: "not_started" };
  });
  const tracks = testing ? all : all.filter(({ status }) => status === "completed");
  res.status(200).json({ status: "success", tracks });
}

/** Starts the test of a track with its first item, or gives back the item already open. */
export async function startPlacement(req, res) {
  const child = await activeChild(req);
  const track = String(req.body.track);
  await assertInPlan(child);

  if (isConfirmed(child, track)) {
    throw new AppError(409, `${LABELS[track]} level changes require teacher confirmation`);
  }
  if (await Assessment.exists({ ...placementOf(child._id, track), status: "completed" })) {
    throw new AppError(409, "This child already has a placement for this track");
  }

  const isOpen = { ...placementOf(child._id, track), status: "in_progress" };
  const open = await Assessment.findOne(isOpen);
  // An open test goes on with its own release, unless it is from before placement v2
  const openBank = open && (await bankOf(open));
  if (
    open?.items.every(({ itemCode }) => findItem(openBank, itemCode)) &&
    open.items.some(({ answeredAt }) => !answeredAt)
  ) {
    return res.status(200).json({ status: "success", placement: openView(openBank, open) });
  }

  // How much of the passage the child reads depends on the Arabic part
  if (track === "quran" && !Number.isInteger(child.arabicLevel)) {
    throw new AppError(409, "The Arabic part comes first");
  }
  if (open) await Assessment.updateOne({ _id: open._id }, { $set: { status: "abandoned" } });

  const firstAyahOnly = track === "quran" && recitationLevelFor(child.arabicLevel) === "beginner";
  // A new test is pinned to the latest release. A track with no questions for this age band has no
  // test, whatever its passages.
  const bank = await currentBank();
  const { items } = bankFor(bank, track, child.ageBand, {
    canListen: Boolean(config.letterAudioDir),
  });
  const first = items.length ? drawNext(bank, { track, firstAyahOnly }, child, []) : null;
  if (!first) throw new AppError(404, "No placement test for this track and age band yet");

  let assessment;
  let assessmentBank = bank;
  try {
    assessment = await Assessment.create({
      familyId: child.familyId,
      ...placementOf(child._id, track),
      placementBank: bank.id,
      items: [first],
      ...(track === "quran" ? { firstAyahOnly } : {}),
    });
  } catch (error) {
    // Two starts at the same moment: one open test per track (unique index), so use that one
    if (error.code !== 11000) throw error;
    assessment = await Assessment.findOne(isOpen);
    if (!assessment) throw error;
    assessmentBank = await bankOf(assessment);
  }
  res.status(201).json({ status: "success", placement: openView(assessmentBank, assessment) });
}

/** The child's open test in the URL, with the checks every answer and reading needs. */
async function openPlacement(req) {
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
function placeOf(assessment, code) {
  const index = assessment.items.findIndex(({ itemCode }) => itemCode === code);
  if (index < 0) throw new AppError(400, "This item was not asked");
  return { index, isOpen: !assessment.items[index].answeredAt };
}

/** The open item again, for a request already counted. */
async function sendCurrent(res, bank, assessmentId) {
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
async function goOn(res, { child, assessment, bank }, index, outcome, notice = null) {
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

/** The answer to the open question. It is marked here, and the child never hears how. */
export async function answerPlacement(req, res) {
  const test = await openPlacement(req);
  const { assessment, bank } = test;
  const { code, choice } = req.body;
  const { index, isOpen } = placeOf(assessment, code);
  const item = findItem(bank, code);
  if (!item.choices?.some(({ id }) => id === choice)) {
    return invalidInput(res, [{ path: ["choice"], message: "Not one of the choices" }]);
  }
  if (!isOpen) return sendCurrent(res, bank, assessment._id);

  return goOn(res, test, index, {
    response: choice,
    correct: choice === item.answer,
    answeredAt: new Date(),
  });
}

/** The AI service's check of one reading: a word, or an ayah of the passage. */
function check(aiClient, item, attemptId, file) {
  const audio = { buffer: file.buffer, mimeType: file.mimetype };
  if (item.kind === "read_word") {
    return aiClient.checkWord({ attemptId, expectedWord: item.expected, audio });
  }
  // "advanced": every check runs, whatever the child's level turns out to be
  return aiClient.analyzeRecitation({ attemptId, ...item.ayah, level: "advanced", audio });
}

/**
 * The open word or ayah, read aloud: its recording; or, without audio, a time that ran out with
 * nothing recorded (timedOut) or the child going on without the microphone (withoutMicrophone). A
 * recording that is not a reading is not counted and the item stays open, with the reason for the
 * app to show (features/placement/services/placementFlow.js).
 */
export async function readPlacement(req, res) {
  const test = await openPlacement(req);
  const { assessment, bank } = test;
  const { index, isOpen } = placeOf(assessment, req.params.code);
  const item = findItem(bank, req.params.code);
  if (!READ_SECONDS[item.kind]) throw new AppError(400, "This item is not read aloud");

  const { clientAttemptId, timedOut, withoutMicrophone } = req.body;
  const saved = assessment.items[index];
  if (!isOpen || saved.lastAttemptId === clientAttemptId) {
    return sendCurrent(res, bank, assessment._id);
  }

  const { file } = req;
  let read;
  if (withoutMicrophone) {
    read = { withoutMicrophone: true };
  } else if (file && file.size > 0) {
    if (!file.mimetype.startsWith("audio/")) {
      return invalidInput(res, [{ path: ["audio"], message: "An audio file is required" }]);
    }
    // Made of the assessment, the item and its counts: a new id for every recording sent, and no
    // child or family id
    const attemptId = [
      assessment._id,
      item.code,
      (saved.reads ?? 0) + 1,
      saved.unclear ?? 0,
      saved.aiFailures ?? 0,
    ].join("-");
    const outcome = await check(req.app.locals.aiClient, item, attemptId, file);
    if (outcome.kind === "fallback") {
      // Ids and the reason only: never audio or child data in logs
      console.warn(`AI placement check failed (${outcome.failure}) for ${attemptId}`);
    }
    read = readOutcome(outcome);
  } else if (file) {
    read = { unclear: "empty" };
  } else if (timedOut) {
    read = { unclear: "timed_out" };
  } else {
    return invalidInput(res, [{ path: ["audio"], message: "An audio file is required" }]);
  }

  const entry = afterReading(askedOf(bank, { items: [saved] })[0], read);
  const { reads, decision, wordErrors, haraka, qalqala, unclear, timeouts, aiFailures } = entry;
  const closedByAi = entry.done && read.aiFailed;
  return goOn(
    res,
    test,
    index,
    {
      reads,
      ...(decision === undefined ? {} : { decision, wordErrors, haraka, qalqala }),
      unclear,
      timeouts,
      aiFailures,
      lastReason: entry.lastReason ?? null,
      lastAttemptId: clientAttemptId,
      ...(entry.done ? { answeredAt: new Date() } : {}),
    },
    closedByAi ? "not_checked" : null,
  );
}
