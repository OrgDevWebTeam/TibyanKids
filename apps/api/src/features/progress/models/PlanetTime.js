// How long a child was on a planet on one day: for the minutes a day of the family's plan
// (src/features/progress/services/planetTime.js) and for Child growth (src/features/progress/services/planetMinutes.js), which shows it from
// the child's first day. It is kept until the child or the family is deleted.
import mongoose from "mongoose";
import { PLANETS } from "../../billing/services/planLines.js";

/** The planets, as a plan names them. */
export const TIMED_PLANETS = PLANETS;

/** A required link to another record, which cannot change. */
const own = (ref) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref,
  required: true,
  immutable: true,
});

const planetTimeSchema = new mongoose.Schema({
  familyId: own("Family"),
  childId: own("Child"),
  planet: { type: String, enum: TIMED_PLANETS, required: true, immutable: true },
  // The platform's day, as for the child's lessons
  day: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true, immutable: true },
  seconds: { type: Number, min: 0, default: 0 },
  // When the planet last said the child is on it
  seenAt: { type: Date, required: true },
});

planetTimeSchema.index({ childId: 1, planet: 1, day: 1 }, { unique: true });

export default mongoose.model("PlanetTime", planetTimeSchema);
