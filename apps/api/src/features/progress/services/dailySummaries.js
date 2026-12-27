// The parent's daily summary (BE-11, FR-PAR-004): for each child who did something yesterday, the
// facts of that day in 3 lines, and a notification in the parent's inbox.
import { settings } from "../../../shared/settings/platformSettings.js";
import Child from "../../children/models/Child.js";
import ChildReflection from "../../children/models/ChildReflection.js";
import DailySummary from "../models/DailySummary.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import ParentObservation from "../../children/models/ParentObservation.js";
import Progress from "../models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import TaskAssignment from "../../tasks/models/TaskAssignment.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { addDays, dayOf, dayRange } from "../../../shared/days.js";

const HOUR_MS = 60 * 60 * 1000;

// Each source of activity, and the date field that says when it happened
const SOURCES = [
  [QuranAttempt, "createdAt"],
  [Progress, "completedAt"],
  [TaskAssignment, "completedAt"],
  [ParentObservation, "createdAt"],
  [ChildReflection, "createdAt"],
];

const inRange = ({ from, to }) => ({ $gte: from, $lt: to });

/** The children with any activity in the range. */
async function childrenWithActivity(range) {
  const ids = new Map();
  for (const [Model, field] of SOURCES) {
    for (const id of await Model.distinct("childId", { [field]: inRange(range) })) {
      ids.set(String(id), id);
    }
  }
  return [...ids.values()];
}

/** What one child did in the range, as counts. */
export async function collectFacts(childId, range) {
  const when = inRange(range);
  const tries = await QuranAttempt.find({ childId, createdAt: when }).select("surah ayah").lean();

  return {
    ayatRecited: new Set(tries.map(({ surah, ayah }) => `${surah}:${ayah}`)).size,
    recitationTries: tries.length,
    lessonsCompleted: await Progress.countDocuments({
      childId,
      status: "completed",
      completedAt: when,
    }),
    tasksCompleted: await TaskAssignment.countDocuments({ childId, completedAt: when }),
    observations: await ParentObservation.countDocuments({ childId, createdAt: when }),
    reflections: await ChildReflection.countDocuments({ childId, createdAt: when }),
  };
}

/**
 * The 3 lines: facts only, each a label and numbers, so no sentence has to agree with a number
 * (Arabic number agreement) and nothing in them judges the child.
 */
export function summaryLines(facts) {
  return [
    {
      en: `Quran: ${facts.ayatRecited} ayat recited, ${facts.recitationTries} tries`,
      ar: `القرآن: الآيات المتلوّة ${facts.ayatRecited}، المحاولات ${facts.recitationTries}`,
    },
    {
      en: `Learning: ${facts.lessonsCompleted} lessons completed, ${facts.tasksCompleted} family tasks completed`,
      ar: `التعلّم: الدروس المكتملة ${facts.lessonsCompleted}، المهام العائلية المكتملة ${facts.tasksCompleted}`,
    },
    {
      en: `Family: ${facts.observations} observations by you, ${facts.reflections} reflections by your child`,
      ar: `العائلة: ملاحظاتك ${facts.observations}، تأمّلات طفلك ${facts.reflections}`,
    },
  ];
}

/** Makes the summary of one child and day, and its notification, together or not at all. */
async function summarize(child, date, range, timeZone) {
  const family = await Family.findById(child.familyId).select("parentId").lean();
  if (!family) return false;

  const facts = await collectFacts(child._id, range);
  try {
    await inTransaction(async (session) => {
      const [summary] = await DailySummary.create(
        [
          {
            familyId: child.familyId,
            childId: child._id,
            date,
            timeZone,
            facts,
            lines: summaryLines(facts),
          },
        ],
        { session },
      );
      await Notification.create(
        [
          {
            userId: family.parentId,
            familyId: child.familyId,
            childId: child._id,
            type: "daily_summary",
            title: {
              en: `${child.name}'s day: ${date}`,
              ar: `يوم ${child.name}: ${date}`,
            },
            summaryId: summary._id,
          },
        ],
        { session },
      );
    });
    return true;
  } catch (error) {
    // Already made by an earlier run
    if (error.code === 11000) return false;
    throw error;
  }
}

/**
 * Makes the summaries of one day (yesterday by default) that do not exist yet, and returns how
 * many were made. Only active children: no summary for a child without consent.
 */
export async function makeDailySummaries({
  date,
  now = new Date(),
  timeZone = settings.timeZone,
} = {}) {
  const day = date ?? addDays(dayOf(now, timeZone), -1);
  const range = dayRange(day, timeZone);

  const ids = await childrenWithActivity(range);
  const children = await Child.find({ _id: { $in: ids }, status: "active" })
    .select("name familyId")
    .lean();

  let made = 0;
  for (const child of children) {
    try {
      if (await summarize(child, day, range, timeZone)) made += 1;
    } catch (error) {
      // One child's problem must not stop the others. Ids only in the log.
      console.error(`Daily summary failed for child ${child._id}: ${error.message}`);
    }
  }
  return made;
}

async function runSafely() {
  try {
    await makeDailySummaries();
  } catch (error) {
    console.error(`Daily summaries failed: ${error.message}`);
  }
}

// Now, and then every hour: yesterday's summaries are made soon after midnight, and a run missed
// while the API was down is made up. A summary that exists is never made twice.
export function startDailySummaries() {
  runSafely();
  setInterval(runSafely, HOUR_MS).unref();
}
