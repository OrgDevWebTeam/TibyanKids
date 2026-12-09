import Child from "../Models/Child.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { findAssignedChild } from "../teaching/assignedChild.js";
import { getLevelUpEligibility } from "../quran/levelUp.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";

export async function getLevelUp(req, res) {
  const found = await findAssignedChild(req, req.params.childId);

  if (!found) {
    throw new AppError(404, "Child not found");
  }

  const eligibility = await getLevelUpEligibility(found.child);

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

    if (child.quranLevel !== expectedLevel) {
      throw new AppError(409, "Quran level has changed");
    }

    const eligibility = await getLevelUpEligibility(child, session);

    if (!eligibility.eligible) {
      throw new AppError(409, "Child is not eligible for a Quran level-up");
    }

    const confirmedAt = new Date();

    const promoted = await Child.findOneAndUpdate(
      {
        _id: child._id,
        familyId: child.familyId,
        status: "active",
        quranLevel: expectedLevel,
        quranLevelConfirmedAt: child.quranLevelConfirmedAt ?? null,
      },
      {
        $set: {
          quranLevel: eligibility.nextLevel,
          quranLevelConfirmedAt: confirmedAt,
          quranLevelConfirmedBy: req.user._id,
        },
      },
      {
        session,
        returnDocument: "after",
        runValidators: true,
      },
    );

    if (!promoted) {
      throw new AppError(409, "Quran level has changed");
    }

    await recordAudit({
      actor: req.user,
      action: "child.quran_level_confirmed",
      target: {
        type: "Child",
        id: child._id,
      },
      meta: {
        field: "quranLevel",
        reason: `${expectedLevel} -> ${promoted.quranLevel}`,
      },
      session,
    });

    return promoted;
  });

  await refreshLearnerProfile(updated._id);

  res.status(200).json({
    status: "success",
    previousLevel: expectedLevel,
    quranLevel: updated.quranLevel,
    confirmedAt: updated.quranLevelConfirmedAt,
  });
}
