// Ending Quran sessions whose time is over (BE-02, FR-QUR-007): the minutes a day the family's plan
// gives on the Quran planet are used up, or the child went away. The server's clock decides, never
// the app's. A session is ended when a request touches it after its deadline, and by a job every
// minute for the sessions nobody touches again.
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import QuranSession from "../models/QuranSession.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { deadlineFrom } from "./sessionRules.js";

const MINUTE_MS = 60 * 1000;

/**
 * The child is on the Quran planet now, so the running session goes on. `over`: today's time is used
 * up, so it ends here. A session that has ended already stays ended.
 */
export async function keepSession(childId, over, now = new Date()) {
  await QuranSession.updateOne(
    { childId, status: "active", deadlineAt: { $gt: now } },
    { $set: { deadlineAt: over ? now : deadlineFrom(now) } },
  );
}

/**
 * Marks one session incomplete and tells the parent, together or not at all. Gives back the
 * session as it is now, and whether this call ended it (another request may have been first).
 */
export async function endTimedOutSession(session) {
  const child = await Child.findById(session.childId).select("name familyId").lean();
  const family = child && (await Family.findById(child.familyId).select("parentId").lean());

  let endedNow = false;
  try {
    await inTransaction(async (dbSession) => {
      const ended = await QuranSession.findOneAndUpdate(
        { _id: session._id, status: "active", deadlineAt: { $lte: new Date() } },
        { $set: { status: "incomplete", endedAt: session.deadlineAt } },
        { returnDocument: "after", session: dbSession },
      );
      if (!ended) return;
      endedNow = true;
      if (!family) return;
      await Notification.create(
        [
          {
            userId: family.parentId,
            familyId: child.familyId,
            childId: child._id,
            type: "quran_session_incomplete",
            // The safe message for a session that ran out of time (FEEDBACK_SESSION_TIMEOUT)
            title: {
              en: `${child.name}: thank you for the effort today! We will continue tomorrow from where we stopped.`,
              ar: `${child.name}: شكرًا على جهدك اليوم! سنكمل غدًا من حيث توقفنا.`,
            },
            sessionId: ended._id,
          },
        ],
        { session: dbSession },
      );
    });
  } catch (error) {
    // The notification already exists: another run ended this session first
    if (error.code !== 11000) throw error;
  }
  return { session: await QuranSession.findById(session._id), endedNow };
}

/** Ends every active session whose time is over. Gives back how many were ended. */
export async function endTimedOutSessions(now = new Date()) {
  const due = await QuranSession.find({ status: "active", deadlineAt: { $lte: now } })
    .select("childId deadlineAt")
    .lean();
  let ended = 0;
  for (const session of due) {
    try {
      if ((await endTimedOutSession(session)).endedNow) ended += 1;
    } catch (error) {
      // Ids only in the log
      console.error(`Ending Quran session ${session._id} failed: ${error.message}`);
    }
  }
  return ended;
}

async function runSafely() {
  try {
    await endTimedOutSessions();
  } catch (error) {
    console.error(`Ending Quran sessions failed: ${error.message}`);
  }
}

export function startSessionTimer() {
  runSafely();
  setInterval(runSafely, MINUTE_MS).unref();
}
