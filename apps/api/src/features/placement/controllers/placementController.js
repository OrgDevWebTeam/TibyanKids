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
import config from "../../../shared/settings/env.js";
import Assessment from "../models/Assessment.js";
import AppError from "../../../shared/AppError.js";
import { activeChild, findMyChild } from "../../../shared/security/findMyChild.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { recitationLevelFor } from "../../quran/services/quranPlan.js";
import { READ_SECONDS, afterReading, readOutcome } from "../services/placementFlow.js";
import { bankFor, findItem } from "../services/placementItems.js";
import { bankOf, currentBank } from "../services/placementBank.js";
import {
  TRACKS,
  LABELS,
  askedOf,
  drawNext,
  openView,
  inPlan,
  assertInPlan,
  isConfirmed,
  partsLeft,
  openPlacement,
  placeOf,
  sendCurrent,
  goOn,
} from "../services/placementSteps.js";

// A placement is a baseline Assessment whose domain is the track
const placementOf = (childId, track) => ({ childId, domain: track, kind: "baseline" });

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
