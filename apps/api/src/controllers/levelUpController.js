// A child's level-up (BE-16): the assigned teacher reads whether the child finished the level's
// plan, and confirms the move. The rules: src/quran/levelUp.js (Quran) and
// src/arabic/arabicLevelUp.js (Arabic). Without `track`, the Quran planet's.
import Child from "../Models/Child.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { findAssignedChild } from "../teaching/assignedChild.js";
import { requireReason } from "../teaching/progressAccess.js";
import { getLevelUpEligibility } from "../quran/levelUp.js";
import { getArabicLevelUpEligibility } from "../arabic/arabicLevelUp.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";

/** Set the shared curriculum level without changing either placement score. */
export async function assignLevel(req, res) {
  const { level } = req.body;
  await inTransaction(async (session) => {
    const found = await findAssignedChild(req, req.params.childId);
    if (!found) throw new AppError(404, "Child not found");
    const previous = await Child.findOneAndUpdate(
      { _id: found.child._id, familyId: found.child.familyId, status: "active" },
      { $set: { level, levelReachedAt: new Date() } },
      { session, runValidators: true },
    );
    if (!previous) throw new AppError(404, "Child not found");
    await recordAudit({
      actor: req.user,
      action: "child.level_assigned",
      target: { type: "Child", id: previous._id },
      meta: { field: "level", reason: `${previous.level ?? "unset"} -> ${level}` },
      session,
    });
  });
  res.json({ status: "success", level });
}

/** What each track reads and writes on the child. */
const TRACKS = {
  quran: {
    name: "Quran",
    eligibility: getLevelUpEligibility,
    level: "quranLevel",
    confirmedAt: "quranLevelConfirmedAt",
    confirmedBy: "quranLevelConfirmedBy",
    action: "child.quran_level_confirmed",
  },
  arabic: {
    name: "Arabic",
    eligibility: getArabicLevelUpEligibility,
    level: "arabicLevel",
    confirmedAt: "arabicLevelConfirmedAt",
    confirmedBy: "arabicLevelConfirmedBy",
    action: "child.arabic_level_confirmed",
  },
};

const trackOf = (value) => (value === "arabic" ? TRACKS.arabic : TRACKS.quran);

export async function getLevelUp(req, res) {
  const found = await findAssignedChild(req, req.params.childId);

  if (!found) {
    throw new AppError(404, "Child not found");
  }

  await requireReason(req, found.child._id);
  const eligibility = await trackOf(req.query.track).eligibility(found.child);

  res.status(200).json({
    status: "success",
    eligibility,
  });
}

export async function confirmLevelUp(req, res) {
  const found = await findAssignedChild(req, req.params.childId);

  if (!found) {
    throw new AppError(404, "Child not found");
  }

  const track = trackOf(req.body.track);
  const expectedLevel = Number(req.body.currentLevel);

  const updated = await inTransaction(async (session) => {
    const authorized = await findAssignedChild(req, req.params.childId);

    if (!authorized) {
      throw new AppError(404, "Child not found");
    }

    const child = await Child.findOne({
      _id: found.child._id,
      familyId: found.child.familyId,
      status: "active",
    }).session(session);

    if (!child) {
      throw new AppError(404, "Child not found");
    }

    if (child[track.level] !== expectedLevel) {
      throw new AppError(409, `${track.name} level has changed`);
    }

    const eligibility = await track.eligibility(child, session);

    if (!eligibility.eligible) {
      throw new AppError(409, `Child is not eligible for a ${track.name} level-up`);
    }

    const promoted = await Child.findOneAndUpdate(
      {
        _id: child._id,
        familyId: child.familyId,
        status: "active",
        [track.level]: expectedLevel,
        [track.confirmedAt]: child[track.confirmedAt] ?? null,
      },
      {
        $set: {
          [track.level]: eligibility.nextLevel,
          [track.confirmedAt]: new Date(),
          [track.confirmedBy]: req.user._id,
        },
      },
      {
        session,
        returnDocument: "after",
        runValidators: true,
      },
    );

    if (!promoted) {
      throw new AppError(409, `${track.name} level has changed`);
    }

    await recordAudit({
      actor: req.user,
      action: track.action,
      target: {
        type: "Child",
        id: child._id,
      },
      meta: {
        field: track.level,
        reason: `${expectedLevel} -> ${promoted[track.level]}`,
      },
      session,
    });

    return promoted;
  });

  await refreshLearnerProfile(updated._id);

  res.status(200).json({
    status: "success",
    previousLevel: expectedLevel,
    [track.level]: updated[track.level],
    confirmedAt: updated[track.confirmedAt],
  });
}
