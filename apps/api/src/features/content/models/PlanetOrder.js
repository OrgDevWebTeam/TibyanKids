import mongoose from "mongoose";

export const ORDERED_PLANETS = ["quran", "faith", "character", "story"];
/** The order of the tasks: one for them all, so a task keeps its place when it changes planet. */
export const TASKS = "tasks";
/** The order of the placement test's questions and passages, by code (Mousa, 2026-12-27). */
export const PLACEMENT = "placement";

// The order the content admin gave a planet's content (src/features/content/services/planetOrder.js): surah numbers
// for Quran, else the first version's id of each lesson or story, so a new version keeps its place.
// The Arabic planet's order is apart (features/arabic/models/ArabicPlan.js).
export default mongoose.model(
  "PlanetOrder",
  new mongoose.Schema(
    {
      planet: {
        type: String,
        enum: [...ORDERED_PLANETS, TASKS, PLACEMENT],
        required: true,
        unique: true,
        immutable: true,
      },
      items: { type: [String], required: true },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    },
    { timestamps: true },
  ),
);
