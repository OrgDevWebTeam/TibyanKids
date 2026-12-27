import mongoose from "mongoose";
import { DAY_MINUTES, overlaps } from "../services/weeklyTime.js";

// The weekly hours a teacher can teach (BE-08). The teacher replaces the whole list at once.
// Times are minutes after midnight in `timeZone` (src/features/teaching/services/weeklyTime.js).
// Every other hour of the week: the most separate windows the 24-hour grid can make
export const MAX_WINDOWS = 84;

const windowSchema = new mongoose.Schema(
  {
    // 0 = Sunday ... 6 = Saturday
    weekday: { type: Number, min: 0, max: 6, required: true },
    start: { type: Number, min: 0, max: DAY_MINUTES, required: true },
    end: { type: Number, min: 0, max: DAY_MINUTES, required: true },
  },
  { _id: false },
);

const teacherAvailabilitySchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    timeZone: { type: String, required: true },

    windows: {
      type: [windowSchema],
      validate: [
        {
          validator: (windows) => windows.length <= MAX_WINDOWS,
          message: `At most ${MAX_WINDOWS} windows`,
        },
        {
          validator: (windows) => windows.every((w) => w.start < w.end),
          message: "A window must end after it starts",
        },
        {
          validator: (windows) =>
            windows.every((a, i) => windows.slice(i + 1).every((b) => !overlaps(a, b))),
          message: "Windows must not overlap",
        },
      ],
    },
  },
  { timestamps: true },
);

teacherAvailabilitySchema.index({ teacherId: 1 }, { unique: true });

const TeacherAvailability = mongoose.model("TeacherAvailability", teacherAvailabilitySchema);
export default TeacherAvailability;
