import mongoose from "mongoose";
// Exactly https://meet.google.com/abc-defg-hij: no other site, no other page, nothing after it
export const MEETING_URL = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

// Keep replaced links private. A null entry means no link had been supplied yet.
export const meetingHistory = {
  type: [
    new mongoose.Schema(
      {
        until: { type: Date, required: true },
        url: { type: String, match: MEETING_URL, default: null },
      },
      { _id: false },
    ),
  ],
  default: undefined,
  select: false,
};

/** The link the lesson had when it ended. */
export function meetingAtEnd(source, end) {
  const previous = source.meetingHistory?.find((change) => change.until >= end);
  return previous ? previous.url : source.meetingUrl;
}
