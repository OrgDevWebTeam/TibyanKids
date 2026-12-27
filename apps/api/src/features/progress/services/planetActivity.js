// Learning that leaves no Progress or Quran attempt of its own. These days count as active too.
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import FaithAttempt from "../../content/models/FaithAttempt.js";
import Progress from "../models/Progress.js";

/** When the child learned on a planet. `scope`: childId and familyId; `when`: a date condition. */
export async function planetActivity(scope, when) {
  const [arabic, answers, replays] = await Promise.all([
    // A recording the teacher could not judge is not the child's attempt, as for the Quran
    ArabicAttempt.find({ ...scope, createdAt: when, teacherDecision: { $ne: "poor_audio" } })
      .select("createdAt")
      .lean(),
    FaithAttempt.find({ ...scope, createdAt: when })
      .select("createdAt")
      .lean(),
    Progress.find({ ...scope, replayedAt: when })
      .select("replayedAt")
      .lean(),
  ]);
  return [
    ...arabic.map((attempt) => attempt.createdAt),
    ...answers.map((attempt) => attempt.createdAt),
    ...replays.map((progress) => progress.replayedAt),
  ];
}
