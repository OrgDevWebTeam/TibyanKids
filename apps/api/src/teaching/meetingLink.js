// The Google Meet link of a lesson. The teacher makes the meeting in their own Google account and
// saves its link here; the API never talks to Google.
import Booking from "../Models/Booking.js";
import GroupSession from "../Models/GroupSession.js";

/**
 * True when this link is already the link of another lesson or group session that is still on. One
 * link for two lessons would let one family walk into another child's lesson.
 */
export async function linkIsTaken(url, { exceptId }) {
  const other = { meetingUrl: { $eq: String(url) }, status: "active", _id: { $ne: exceptId } };
  const [booking, session] = await Promise.all([
    Booking.exists(other),
    GroupSession.exists({ ...other, endsAt: { $gt: new Date() } }),
  ]);
  return Boolean(booking || session);
}

// Compare and update atomically so concurrent edits cannot silently replace another URL.
export function saveMeetingUrl(Model, mine, before, meetingUrl) {
  const previous = before.meetingUrl ?? null;
  return Model.findOneAndUpdate(
    { ...mine, meetingUrl: previous },
    {
      $set: { meetingUrl },
      ...(previous !== meetingUrl
        ? { $push: { meetingHistory: { until: new Date(), url: previous } } }
        : {}),
    },
    { returnDocument: "after", runValidators: true },
  );
}
