import mongoose from "mongoose";
const expiry = { type: Date, required: true, expires: 0 };
export const AdminConfirmation = mongoose.model(
  "AdminConfirmation",
  new mongoose.Schema({
    _id: String,
    binding: { type: String, required: true },
    expiresAt: expiry,
  }),
);
export const AdminAttempts = mongoose.model(
  "AdminAttempts",
  new mongoose.Schema({ _id: mongoose.Schema.Types.ObjectId, failures: Number, expiresAt: expiry }),
);
