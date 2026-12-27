// The content's readable code (tibyan v2, "content admin": "CW-0124" under each title, and
// "Search · Title or ID"). Made by the API when content is first created, never changed, and shared
// by every version of it, so the content team can name a piece of content in a message.
import Counter from "../../../shared/models/Counter.js";

export const CODE_PREFIX = "CW-";
export const CODE_PATTERN = /^CW-\d{4,}$/;

/** The code for a number: CW- and at least 4 digits. */
export const codeFor = (number) => `${CODE_PREFIX}${String(number).padStart(4, "0")}`;

/** Takes the next number and gives its code. */
export async function nextContentCode(session) {
  const counter = await Counter.findOneAndUpdate(
    { _id: "content" },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session: session ?? undefined },
  );
  return codeFor(counter.seq);
}
