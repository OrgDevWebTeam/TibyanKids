// Counts the automatic emails by day and kind. Counting never holds up or fails an email.
import mongoose from "mongoose";
import EmailTally, { EMAIL_KINDS } from "../models/EmailTally.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const TALLY_DAYS = 30;

/** The start of the day. */
const dayOf = (date) => new Date(Math.floor(date.getTime() / DAY_MS) * DAY_MS);

/** Counts an email as sent or failed. */
export async function countEmail(kind, sent) {
  if (!kind || mongoose.connection.readyState !== 1) return;
  const now = new Date();
  try {
    await EmailTally.updateOne(
      { day: dayOf(now), kind },
      { $inc: { [sent ? "sent" : "failed"]: 1 }, ...(sent ? { $max: { lastSentAt: now } } : {}) },
      { upsert: true },
    );
  } catch (error) {
    console.error(`An email (${kind}) was not counted: ${error.message}`);
  }
}

/** Every kind, also one that was not sent, and the first day that is counted. null: none is yet. */
export async function emailTotals(now = new Date()) {
  const from = dayOf(new Date(now.getTime() - (TALLY_DAYS - 1) * DAY_MS));
  const [rows, first] = await Promise.all([
    EmailTally.aggregate([
      { $match: { day: { $gte: from } } },
      {
        $group: {
          _id: "$kind",
          sent: { $sum: "$sent" },
          failed: { $sum: "$failed" },
          lastSentAt: { $max: "$lastSentAt" },
        },
      },
    ]),
    EmailTally.findOne({ day: { $gte: from } })
      .sort({ day: 1 })
      .select("day")
      .lean(),
  ]);
  const byKind = new Map(rows.map((row) => [row._id, row]));
  return {
    since: first?.day ?? null,
    kinds: EMAIL_KINDS.map((kind) => {
      const { sent = 0, failed = 0, lastSentAt = null } = byKind.get(kind) ?? {};
      return { kind, sent, failed, lastSentAt };
    }),
  };
}
