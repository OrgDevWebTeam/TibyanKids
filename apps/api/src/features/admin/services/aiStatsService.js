import QuranAttempt from "../../quran/models/QuranAttempt.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import Child from "../../children/models/Child.js";
import {
  AI_STATS_VERSION,
  AI_STATS_MIN_GROUP_SIZE,
  AI_STATS_NOTE_SOURCES,
} from "@tibyan/contracts";
import {
  summarizeAyat,
  summarizeWords,
  summarizeEscalations,
  summarizeTeacherAgreement,
} from "./aiStatsSummary.js";
import { summarizeDays } from "./aiStatsDays.js";

// Retrieve children's current age bands.
async function loadAgeBands(attempts) {
  const childIds = [...new Set(attempts.map((attempt) => String(attempt.childId)))];

  const children = await Child.find({
    _id: { $in: childIds },
  }).select("_id dateOfBirth");

  return new Map(children.map((child) => [String(child._id), child.ageBand]));
}

// Retrieve database records and build the complete AI statistics response.
export async function buildAiStats(range) {
  const dateFilter = {
    $gte: range.startDate,
    $lt: range.endExclusive,
  };

  const [ayatAttempts, wordAttempts, openedNotes, decidedNotes, openNow] = await Promise.all([
    QuranAttempt.find({
      createdAt: dateFilter,
    })
      .select(
        "childId level result.decision result.model result.modelVersion result.processingMs aiFailure createdAt -_id",
      )
      .lean(),

    ArabicAttempt.find({
      stage: "words",
      result: { $ne: null, $exists: true },
      createdAt: dateFilter,
    })
      .select(
        "childId result.decision result.model result.modelVersion result.processingMs aiFailure createdAt -_id",
      )
      .lean(),

    // Only the notes about the model: an unclear_audio note has no model result in it
    TeacherNote.find({
      createdAt: dateFilter,
      source: { $in: AI_STATS_NOTE_SOURCES },
    })
      .select("source createdAt -_id")
      .lean(),

    TeacherNote.find({
      decidedAt: dateFilter,
      source: { $in: AI_STATS_NOTE_SOURCES },
    })
      .select("source decision createdAt decidedAt -_id")
      .lean(),

    TeacherNote.countDocuments({
      status: "open",
      source: { $in: AI_STATS_NOTE_SOURCES },
    }),
  ]);

  const ageBands = await loadAgeBands([...ayatAttempts, ...wordAttempts]);

  return {
    statsVersion: AI_STATS_VERSION,

    from: range.from,
    to: range.to,

    generatedAt: new Date().toISOString(),

    minGroupSize: AI_STATS_MIN_GROUP_SIZE,

    ayat: summarizeAyat(ayatAttempts, ageBands),

    words: summarizeWords(wordAttempts, ageBands),

    escalations: summarizeEscalations(openedNotes, decidedNotes, openNow),

    teacherAgreement: summarizeTeacherAgreement(decidedNotes),

    days: summarizeDays(range, ayatAttempts, wordAttempts, openedNotes),
  };
}
