// A child's level-up (BE-16): the assigned teacher reads whether the child finished the level's
// plan, and confirms the move. The rules: src/features/quran/services/levelUp.js (Quran) and
// src/features/arabic/services/arabicLevelUp.js (Arabic). Without `track`, the Quran planet's.
import { limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import { LEVELS, levelIndex } from "../../content/services/contentLevels.js";
import Child from "../../children/models/Child.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { findAssignedChild } from "../../teaching/services/assignedChild.js";
import { requireReason } from "../../teaching/services/progressAccess.js";
import { getLevelUpEligibility } from "../../quran/services/levelUp.js";
import { getArabicLevelUpEligibility } from "../../arabic/services/arabicLevelUp.js";
import { refreshLearnerProfile } from "../services/learnerProfile.js";

/** Whether the family's plan lets the child go up a level. */
const levelUpAllowed = async (child) => (await limitsOfFamily(child.familyId)).levelUp;
/** The error when the plan has no level increase. */
const notInPlan = () => overLimit("The family's plan has no level increase");

/** Set the shared curriculum level without changing either placement score. */
export async function assignLevel(req, res) {
  const { level } = req.body;
  await inTransaction(async (session) => {
    const found = await findAssignedChild(req, req.params.childId);
    if (!found) throw new AppError(404, "Child not found");
    // The first level and a lower one can always be set
    const now = found.child.level;
    const higher = LEVELS.includes(now) && levelIndex(level) > levelIndex(now);
    if (higher && !(await levelUpAllowed(found.child))) throw notInPlan();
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

/** The Arabic or the Quran level. */
const trackOf = (value) => (value === "arabic" ? TRACKS.arabic : TRACKS.quran);

/** Whether the child can go up a level, for the teacher. */
export async function getLevelUp(req, res) {
  const found = await findAssignedChild(req, req.params.childId);

  if (!found) {
    throw new AppError(404, "Child not found");
  }

  await requireReason(req, found.child._id);
  const eligibility = await trackOf(req.query.track).eligibility(found.child);

  const inPlan = await levelUpAllowed(found.child);
  res.status(200).json({
    status: "success",
    // `inPlan` false: the family's plan keeps the child on the level
    eligibility: { ...eligibility, inPlan, eligible: eligibility.eligible && inPlan },
  });
}

/** The teacher moves the child up a level. */
export async function confirmLevelUp(req, res) {
  const found = await findAssignedChild(req, req.params.childId);

  if (!found) {
    throw new AppError(404, "Child not found");
  }

  if (!(await levelUpAllowed(found.child))) throw notInPlan();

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

    const eligibility = await track.eligibility(child, session);
    if (eligibility.currentLevel !== expectedLevel) {
      throw new AppError(409, `${track.name} level has changed`);
    }

    if (!eligibility.eligible) {
      throw new AppError(409, `Child is not eligible for a ${track.name} level-up`);
    }

    const promoted = await Child.findOneAndUpdate(
      {
        _id: child._id,
        familyId: child.familyId,
        status: "active",
        // null: a child who started without the placement test (src/features/progress/services/tracks.js)
        [track.level]: child[track.level] ?? null,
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
