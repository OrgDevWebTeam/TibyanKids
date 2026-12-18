// The placement test (BE-05): one per track, for the child's age band. The child answers, the API
// marks the answers (the browser never sees the right ones) and gives a starting level from 0 to 5.
import mongoose from "mongoose";
import Assessment from "../Models/Assessment.js";
import Child from "../Models/Child.js";

import AppError from "../utils/AppError.js";
import { activeChild, findMyChild } from "../utils/findMyChild.js";
import { recordAssessmentEvidence } from "../growth/growthService.js";
import { rewardJustNow } from "../rewards/rewardService.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";
import { setStartingLevel } from "../learner/childLevel.js";
import {
  PLACEMENT_TRACKS,
  findItem,
  forChild,
  itemsFor,
  levelForScore,
} from "../placement/placementItems.js";

// A placement is a baseline Assessment whose domain is the track
const placementOf = (childId, track) => ({ childId, domain: track, kind: "baseline" });

// What the app shows while the test is open: the questions, never the answers
const openView = (assessment) => ({
  id: assessment._id,
  track: assessment.domain,
  status: assessment.status,
  savedAnswers: assessment.items
    .filter((i) => i.response)
    .map((i) => ({ code: i.itemCode, choice: i.response })),
  questions: assessment.items.map((item) => forChild(findItem(item.itemCode))),
});

const doneView = (assessment) => ({
  id: assessment._id,
  track: assessment.domain,
  status: assessment.status,
  score: assessment.score,
  level: assessment.level,
  completedAt: assessment.completedAt,
});

/** Where the child stands in each track: not started, open, or placed with a level. */
export async function getPlacements(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  const found = await Assessment.find({
    childId: child._id,
    kind: "baseline",
    domain: { $in: Object.keys(PLACEMENT_TRACKS) },
    status: { $in: ["in_progress", "completed"] },
  }).lean();

  const tracks = Object.keys(PLACEMENT_TRACKS).map((track) => {
    const done = found.find((a) => a.domain === track && a.status === "completed");
    if (done) return doneView(done);
    const open = found.find((a) => a.domain === track && a.status === "in_progress");
    return open ? { id: open._id, track, status: "in_progress" } : { track, status: "not_started" };
  });
  res.status(200).json({ status: "success", tracks });
}

/** Starts the test of a track, or gives back the one already open. */
export async function startPlacement(req, res) {
  const child = await activeChild(req);
  const { track } = req.body;

  if (track === "quran" && child.quranLevelConfirmedAt) {
    throw new AppError(409, "Quran level changes require teacher confirmation");
  }

  if (await Assessment.exists({ ...placementOf(child._id, track), status: "completed" })) {
    throw new AppError(409, "This child already has a placement for this track");
  }

  if (req.body.answer) {
    const { assessmentId, code, choice } = req.body.answer;
    if (!findItem(code)?.choices.some((option) => option.id === choice))
      throw new AppError(400, "Invalid question or choice");
    const saved = await Assessment.findOneAndUpdate(
      {
        ...placementOf(child._id, String(track)),
        _id: { $eq: String(assessmentId) },
        status: "in_progress",
        "items.itemCode": { $eq: String(code) },
      },
      { $set: { "items.$.response": choice, "items.$.answeredAt": new Date() } },
      { returnDocument: "after" },
    );
    if (!saved) throw new AppError(404, "Open placement question not found");
    return res.json({ status: "success", placement: openView(saved) });
  }
  // An open test is given back, unless the questions changed since it started
  const open = await Assessment.findOne({
    ...placementOf(child._id, track),
    status: "in_progress",
  });
  if (open && open.items.every((item) => findItem(item.itemCode))) {
    return res.status(200).json({ status: "success", placement: openView(open) });
  }
  if (open) await Assessment.updateOne({ _id: open._id }, { $set: { status: "abandoned" } });

  const items = itemsFor(track, child.ageBand);
  if (items.length === 0) {
    throw new AppError(404, "No placement test for this track and age band yet");
  }

  let assessment;
  try {
    assessment = await Assessment.create({
      familyId: child.familyId,
      ...placementOf(child._id, track),
      items: items.map((item) => ({ itemCode: item.code, answeredAt: null })),
    });
  } catch (error) {
    // Two starts at the same moment: one open test per track (unique index), so use that one
    if (error.code !== 11000) throw error;
    assessment = await Assessment.findOne({
      ...placementOf(child._id, track),
      status: "in_progress",
    });
  }
  res.status(201).json({ status: "success", placement: openView(assessment) });
}

/** Marks the answers, finishes the test and saves the starting level on the child. */
export async function answerPlacement(req, res) {
  const child = await activeChild(req);
  const { assessmentId } = req.params;
  if (!mongoose.isValidObjectId(assessmentId)) throw new AppError(404, "Placement not found");

  const assessment = await Assessment.findOne({
    _id: { $eq: String(assessmentId) },
    childId: child._id,
    kind: "baseline",
    domain: { $in: Object.keys(PLACEMENT_TRACKS) },
  });
  if (!assessment) throw new AppError(404, "Placement not found");
  if (assessment.domain === "quran" && child.quranLevelConfirmedAt) {
    throw new AppError(409, "Quran level changes require teacher confirmation");
  }
  if (assessment.status !== "in_progress") {
    throw new AppError(409, "This placement is already finished");
  }

  // Every question of the test answered once, and nothing else
  const asked = assessment.items.map((item) => item.itemCode);
  const given = new Map(req.body.answers.map(({ code, choice }) => [code, choice]));
  if (
    given.size !== req.body.answers.length ||
    given.size !== asked.length ||
    !asked.every((code) => given.has(code))
  ) {
    throw new AppError(400, "Answer each question of this test exactly once");
  }

  const now = new Date();
  const items = asked.map((code) => {
    const item = findItem(code);
    const choice = given.get(code);
    return { itemCode: code, response: choice, correct: choice === item?.answer, answeredAt: now };
  });
  const right = items.filter((item) => item.correct).length;
  const score = Math.round((right / items.length) * 100);
  const level = levelForScore(score);

  // Finished in one step that only works while the test is still open, so two answers sent at
  // the same moment cannot both finish it
  const finished = await Assessment.findOneAndUpdate(
    { _id: assessment._id, status: "in_progress" },
    { $set: { items, score, level, status: "completed", completedAt: now } },
    { new: true, runValidators: true },
  );
  if (!finished) throw new AppError(409, "This placement is already finished");

  await Child.updateOne(
    {
      _id: child._id,
      ...(finished.domain === "quran" ? { quranLevelConfirmedAt: null } : {}),
    },
    { $set: { [PLACEMENT_TRACKS[finished.domain]]: level } },
  );
  // The first level of the planets, from both tests (src/learner/childLevel.js)
  await setStartingLevel(child._id);
  await refreshLearnerProfile(child._id);

  // Evidence for the Growth Map, as when an assessment is saved. It must not undo the placement.
  try {
    await recordAssessmentEvidence(finished);
  } catch (error) {
    console.error(`Growth evidence failed for assessment ${finished._id}: ${error.message}`);
  }

  res.status(200).json({
    status: "success",
    placement: { ...doneView(finished), right, total: items.length },
    reward: await rewardJustNow(child),
  });
}
