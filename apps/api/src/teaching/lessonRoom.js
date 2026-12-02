// The video room of a weekly lesson (BE-09). Only the booking's two sides get in: the parent's
// account (for the child) and the teacher. The Jitsi server checks a signed token (JWT) that is
// good for this one room and only around the lesson time. Without the token nobody can join, and
// the room name cannot be guessed.
import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";
import config from "../config/env.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";

// The room opens this long before the lesson starts
export const OPENS_EARLY_MINUTES = 10;

const MINUTE_MS = 60 * 1000;

// The key for room names is made from JWT_SECRET with a label of its own (as for email codes), so
// a room name stays the same for a booking and never matches a key used for anything else
const roomKey = createHmac("sha256", config.jwtSecret).update("lesson-room").digest();

/** The room of a booking: the same every week, and impossible to guess from the booking id. */
export const roomName = (bookingId) =>
  `tibyan-${createHmac("sha256", roomKey).update(String(bookingId)).digest("hex").slice(0, 32)}`;

/**
 * When the room of this booking is open around `now`: from 10 minutes before the lesson to its
 * end, on the booking's weekday in its time zone. `open` says whether `now` is inside; otherwise
 * `opensAt` is the next time it opens.
 */
export function lessonWindow(booking, now = new Date()) {
  const today = dayOf(now, booking.timeZone);
  // A lesson ends by midnight, so today's lesson is the earliest that can still be open; tomorrow's
  // may already be open before midnight (a lesson at 00:00)
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = addDays(today, offset);
    if (weekdayOf(day) !== booking.weekday) continue;
    const startsAt = new Date(
      startOfDay(day, booking.timeZone).getTime() + booking.start * MINUTE_MS,
    );
    const opensAt = new Date(startsAt.getTime() - OPENS_EARLY_MINUTES * MINUTE_MS);
    const closesAt = new Date(startsAt.getTime() + booking.minutes * MINUTE_MS);
    if (now < closesAt) return { open: now >= opensAt, opensAt, startsAt, closesAt };
  }
  return null; // never reached: some day in the next week is the booking's weekday
}

/**
 * The token for one person to join the room of this booking, valid until the lesson ends.
 * The teacher is the moderator. `jitsi` is config.jitsi.
 */
export function roomToken({ booking, window, user, jitsi = config.jitsi }) {
  const room = roomName(booking._id);
  const token = jwt.sign(
    {
      aud: "jitsi",
      iss: jitsi.appId,
      sub: jitsi.domain,
      room,
      nbf: Math.floor(window.opensAt.getTime() / 1000),
      exp: Math.floor(window.closesAt.getTime() / 1000),
      context: { user: { id: String(user.id), name: user.name, moderator: user.moderator } },
    },
    jitsi.appSecret,
    { algorithm: "HS256" },
  );
  return { domain: jitsi.domain, room, token, opensAt: window.opensAt, closesAt: window.closesAt };
}
