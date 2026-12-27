import QuranAttempt from "../../quran/models/QuranAttempt.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import Child from "../../children/models/Child.js";

import {
  AI_STATS_VERSION,
  AI_STATS_MIN_GROUP_SIZE,
  AI_STATS_MAX_DAYS,
  AI_STATS_DEFAULT_DAYS,
  AI_STATS_AGE_BANDS,
  AI_STATS_FAILURES,
  AI_STATS_NOTE_SOURCES,
  RECITATION_LEVELS,
} from "@tibyan/contracts";

const DAY_MS = 24 * 60 * 60 * 1000;

// Round a rate to three decimal places.
function roundRate(value) {
  return Math.round(value * 1000) / 1000;
}

// Calculate a percentile using the nearest-rank method.
function percentile(values, p) {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(p * sorted.length) - 1;

  return sorted[index];
}

// Calculate statistics for a group of AI attempts.
function summarizeAttempts(attempts) {
  const count = attempts.length;

  const decisions = {
    accepted: 0,
    error: 0,
    uncertain: 0,
  };

  const fallbacksByFailure = Object.fromEntries(AI_STATS_FAILURES.map((failure) => [failure, 0]));

  let fallbacks = 0;
  const latencies = [];

  for (const attempt of attempts) {
    decisions[attempt.result.decision] += 1;

    if (attempt.aiFailure) {
      fallbacks += 1;
      fallbacksByFailure[attempt.aiFailure] += 1;
    }

    latencies.push(attempt.result.processingMs);
  }

  const enoughData = count >= AI_STATS_MIN_GROUP_SIZE;

  return {
    attempts: count,
    decisions,

    decisionRates: {
      accepted: enoughData ? roundRate(decisions.accepted / count) : null,

      error: enoughData ? roundRate(decisions.error / count) : null,

      uncertain: enoughData ? roundRate(decisions.uncertain / count) : null,
    },

    fallbacks,
    fallbacksByFailure,

    fallbackRate: enoughData ? roundRate(fallbacks / count) : null,

    latencyMs: enoughData
      ? {
          p50: Math.round(percentile(latencies, 0.5)),
          p95: Math.round(percentile(latencies, 0.95)),
          max: Math.round(percentile(latencies, 1)),
        }
      : null,
  };
}

// Convert a date string into a valid UTC date.
function parseUtcDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  if (date.toISOString().slice(0, 10) !== value) {
    return null;
  }

  return date;
}

// Validate the requested date range.
export function resolveDateRange(query, now = new Date()) {
  const today = now.toISOString().slice(0, 10);

  const to = query.to ?? today;
  const endDate = parseUtcDate(to);

  if (!endDate) {
    return {
      issues: [
        {
          path: ["to"],
          message: "Invalid calendar date",
        },
      ],
    };
  }

  const from =
    query.from ??
    new Date(endDate.getTime() - (AI_STATS_DEFAULT_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);

  const startDate = parseUtcDate(from);

  if (!startDate) {
    return {
      issues: [
        {
          path: ["from"],
          message: "Invalid calendar date",
        },
      ],
    };
  }

  if (startDate > endDate) {
    return {
      issues: [
        {
          path: ["from"],
          message: "from must not be after to",
        },
      ],
    };
  }

  const numberOfDays = (endDate.getTime() - startDate.getTime()) / DAY_MS + 1;

  if (numberOfDays > AI_STATS_MAX_DAYS) {
    return {
      issues: [
        {
          path: ["from"],
          message: `Date range must not exceed ${AI_STATS_MAX_DAYS} days`,
        },
      ],
    };
  }

  const endExclusive = new Date(endDate.getTime() + DAY_MS);

  return {
    from,
    to,
    startDate,
    endExclusive,
    numberOfDays,
  };
}

// Group Quran attempts by recitation level.
function summarizeByLevel(attempts) {
  return RECITATION_LEVELS.map((level) => ({
    level,
    ...summarizeAttempts(attempts.filter((attempt) => attempt.level === level)),
  }));
}

// Retrieve children's current age bands.
async function loadAgeBands(attempts) {
  const childIds = [...new Set(attempts.map((attempt) => String(attempt.childId)))];

  const children = await Child.find({
    _id: { $in: childIds },
  }).select("_id dateOfBirth");

  return new Map(children.map((child) => [String(child._id), child.ageBand]));
}

// Group attempts by the child's current age band.
function summarizeByAgeBand(attempts, ageBands) {
  return AI_STATS_AGE_BANDS.map((ageBand) => ({
    ageBand,
    ...summarizeAttempts(
      attempts.filter((attempt) => ageBands.get(String(attempt.childId)) === ageBand),
    ),
  }));
}

// Group attempts by AI model and model version.
function summarizeByModel(attempts) {
  const groups = new Map();

  for (const attempt of attempts) {
    const { model, modelVersion } = attempt.result;

    const key = JSON.stringify([model, modelVersion]);

    if (!groups.has(key)) {
      groups.set(key, {
        model,
        modelVersion,
        attempts: [],
      });
    }

    groups.get(key).attempts.push(attempt);
  }

  return [...groups.values()]
    .map((group) => ({
      model: group.model,
      modelVersion: group.modelVersion,
      ...summarizeAttempts(group.attempts),
    }))
    .sort(
      (a, b) =>
        b.attempts - a.attempts ||
        a.model.localeCompare(b.model) ||
        a.modelVersion.localeCompare(b.modelVersion),
    );
}

// Build Quran statistics.
function summarizeAyat(attempts, ageBands) {
  return {
    total: summarizeAttempts(attempts),
    byLevel: summarizeByLevel(attempts),
    byAgeBand: summarizeByAgeBand(attempts, ageBands),
    byModel: summarizeByModel(attempts),
  };
}

// Build Arabic word statistics.
function summarizeWords(attempts, ageBands) {
  return {
    total: summarizeAttempts(attempts),
    byAgeBand: summarizeByAgeBand(attempts, ageBands),
    byModel: summarizeByModel(attempts),
  };
}

// Calculate escalation statistics.
function summarizeEscalations(openedNotes, decidedNotes, openNow) {
  const openedBySource = Object.fromEntries(AI_STATS_NOTE_SOURCES.map((source) => [source, 0]));

  for (const note of openedNotes) {
    openedBySource[note.source] += 1;
  }

  const decisionHours = decidedNotes.map(
    (note) => (new Date(note.decidedAt).getTime() - new Date(note.createdAt).getTime()) / 3600000,
  );

  const enoughData = decidedNotes.length >= AI_STATS_MIN_GROUP_SIZE;

  return {
    opened: openedNotes.length,
    openedBySource,
    decided: decidedNotes.length,
    openNow,

    hoursToDecision: enoughData
      ? {
          p50: Math.round(percentile(decisionHours, 0.5) * 10) / 10,
          p95: Math.round(percentile(decisionHours, 0.95) * 10) / 10,
        }
      : null,
  };
}

// Summarize teacher decisions for a specific note source.
function summarizeTeacherDecisions(notes, source) {
  const selected = notes.filter((note) => note.source === source);

  return {
    decided: selected.length,

    correct: selected.filter((note) => note.decision === "correct").length,

    needsPractice: selected.filter((note) => note.decision === "needs_practice").length,

    poorAudio: selected.filter((note) => note.decision === "poor_audio").length,
  };
}

// Calculate teacher agreement statistics.
function summarizeTeacherAgreement(decidedNotes) {
  const uncertainAyat = summarizeTeacherDecisions(decidedNotes, "uncertain_ayah");

  const reviewSample = summarizeTeacherDecisions(decidedNotes, "review_sample");

  const judged = reviewSample.correct + reviewSample.needsPractice;

  const missedErrorRate =
    judged >= AI_STATS_MIN_GROUP_SIZE ? roundRate(reviewSample.needsPractice / judged) : null;

  return {
    uncertainAyat,

    reviewSample: {
      ...reviewSample,
      missedErrorRate,
    },
  };
}

// Build daily statistics, including days with no activity.
function summarizeDays(range, ayatAttempts, wordAttempts, openedNotes) {
  const days = new Map();

  for (let i = 0; i < range.numberOfDays; i += 1) {
    const date = new Date(range.startDate.getTime() + i * DAY_MS).toISOString().slice(0, 10);

    days.set(date, {
      date,
      ayatAttempts: 0,
      ayatUncertain: 0,
      wordAttempts: 0,
      wordUncertain: 0,
      fallbacks: 0,
      escalationsOpened: 0,
    });
  }

  for (const attempt of ayatAttempts) {
    const date = new Date(attempt.createdAt).toISOString().slice(0, 10);

    const day = days.get(date);

    if (!day) continue;

    day.ayatAttempts += 1;

    if (attempt.result.decision === "uncertain") {
      day.ayatUncertain += 1;
    }

    if (attempt.aiFailure) {
      day.fallbacks += 1;
    }
  }

  for (const attempt of wordAttempts) {
    const date = new Date(attempt.createdAt).toISOString().slice(0, 10);

    const day = days.get(date);

    if (!day) continue;

    day.wordAttempts += 1;

    if (attempt.result.decision === "uncertain") {
      day.wordUncertain += 1;
    }

    if (attempt.aiFailure) {
      day.fallbacks += 1;
    }
  }

  for (const note of openedNotes) {
    const date = new Date(note.createdAt).toISOString().slice(0, 10);

    const day = days.get(date);

    if (day) {
      day.escalationsOpened += 1;
    }
  }

  return [...days.values()];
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
