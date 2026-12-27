// The learner profile of a child, for their parent (BE-03)
import LearnerProfile from "../models/LearnerProfile.js";
import AppError from "../../../shared/AppError.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { rebuildLearnerProfile } from "../services/learnerProfile.js";

/** The learner profile as the parent sees it. */
const view = (profile) => ({
  levels: profile.levels,
  lastAyah: profile.lastAyah,
  ayat: profile.ayat,
  repeatedErrors: profile.repeatedErrors,
  attemptCount: profile.attemptCount,
  updatedAt: profile.updatedAt,
});

/** The child's learner profile, made on the first read. */
export async function getLearnerProfile(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  // Made on first read for a child who has none yet (for example, from before BE-03)
  const profile =
    (await LearnerProfile.findOne({ childId: child._id }).lean()) ??
    (await rebuildLearnerProfile(child._id));

  res.status(200).json({ status: "success", profile: view(profile) });
}
