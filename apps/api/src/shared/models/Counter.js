import mongoose from "mongoose";

// A number that only goes up, one per name: the next readable code of a piece of content
// (CW-0001, src/features/content/services/contentCode.js). Taken with $inc, so two requests never get the same one.
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);

const Counter = mongoose.model("Counter", counterSchema);

export default Counter;
