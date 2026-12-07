// The AI statistics of the admin page (AI-06, docs/contracts/ai-stats.md): how the AI is doing with
// the real children, computed on request from what the API already saves. Numbers only: no child,
// family or teacher id, no audio and no text. The answer is checked with aiStatsSchema, so a field
// that is not in the contract can never be sent.
import {
  AI_STATS_AGE_BANDS,
  AI_STATS_DEFAULT_DAYS,
  AI_STATS_FAILURES,
  AI_STATS_MAX_DAYS,
  AI_STATS_MIN_GROUP_SIZE,
  AI_STATS_NOTE_SOURCES,
  AI_STATS_VERSION,
  RECITATION_LEVELS,
  aiStatsSchema,
} from "@tibyan/contracts";
import ArabicAttempt from "../Models/ArabicAttempt.js";
import Child, { ageBandOn } from "../Models/Child.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import TeacherNote from "../Models/TeacherNote.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DECISIONS = ["accepted", "error", "uncertain"];

const round = (value, places) => Number(value.toFixed(places));
const dayOf = (date) => date.toISOString().slice(0, 10);
const startOf = (day) => new Date(`${day}T00:00:00.000Z`);

/** The value at rank ceil(p × n) of values sorted from small to large (nearest rank). */
export function percentile(sorted, p) {
  return sorted[Math.max(Math.ceil(p * sorted.length), 1) - 1];
}

/** part / whole with 3 decimals, or null when the group is too small to show a rate. */
export function rateOf(part, whole) {
  return whole < AI_STATS_MIN_GROUP_SIZE ? null : round(part / whole, 3);
}

/**
 * The window of UTC days, both included: today and the 6 days before by default. Returns the
 * dates, or { problem } when the query asks for something the contract does not allow.
 */
export function statsWindow({ from, to } = {}, now = new Date()) {
  const last = to ?? dayOf(now);
  const first =
    from ?? dayOf(new Date(startOf(last).getTime() - (AI_STATS_DEFAULT_DAYS - 1) * DAY_MS));
  const start = startOf(first);
  const end = new Date(startOf(last).getTime() + DAY_MS);

  // A date like 2026-02-31 is not a day, although it has the right form
  if (Number.isNaN(start.getTime()) || dayOf(start) !== first)
    return { problem: "from is not a day" };
  if (Number.isNaN(end.getTime()) || dayOf(startOf(last)) !== last)
    return { problem: "to is not a day" };
  if (start >= end) return { problem: "from must not be after to" };
  const length = (end - start) / DAY_MS;
  if (length > AI_STATS_MAX_DAYS) return { problem: `at most ${AI_STATS_MAX_DAYS} days` };

  const days = Array.from({ length }, (_, i) => dayOf(new Date(start.getTime() + i * DAY_MS)));
  return { from: first, to: last, start, end, days };
}

/** The numbers of one group of attempts ({ decision, processingMs, aiFailure }). */
export function groupStats(records) {
  const attempts = records.length;
  const decisions = Object.fromEntries(DECISIONS.map((d) => [d, 0]));
  const fallbacksByFailure = Object.fromEntries(AI_STATS_FAILURES.map((f) => [f, 0]));
  let fallbacks = 0;
  for (const record of records) {
    decisions[record.decision] += 1;
    if (record.aiFailure) {
      fallbacks += 1;
      fallbacksByFailure[record.aiFailure] += 1;
    }
  }

  const times = records.map((r) => r.processingMs).sort((a, b) => a - b);
  const small = attempts < AI_STATS_MIN_GROUP_SIZE;
  return {
    attempts,
    decisions,
    decisionRates: Object.fromEntries(DECISIONS.map((d) => [d, rateOf(decisions[d], attempts)])),
    fallbacks,
    fallbacksByFailure,
    fallbackRate: rateOf(fallbacks, attempts),
    latencyMs: small
      ? null
      : {
          p50: Math.round(percentile(times, 0.5)),
          p95: Math.round(percentile(times, 0.95)),
          max: Math.round(times[times.length - 1]),
        },
  };
}

/** One row per model and version seen, most attempts first (then by name, so the order is fixed). */
function byModel(records) {
  const groups = new Map();
  for (const record of records) {
    const key = `${record.model}\u0000${record.modelVersion}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return [...groups.values()]
    .map((group) => ({
      model: group[0].model,
      modelVersion: group[0].modelVersion,
      ...groupStats(group),
    }))
    .sort(
      (a, b) =>
        b.attempts - a.attempts ||
        a.model.localeCompare(b.model) ||
        a.modelVersion.localeCompare(b.modelVersion),
    );
}

/** The age bands, always all three. A child outside 6-14 on the day of an attempt is left out. */
const byAgeBand = (records) =>
  AI_STATS_AGE_BANDS.map((ageBand) => ({
    ageBand,
    ...groupStats(records.filter((r) => r.ageBand === ageBand)),
  }));

/** Flattens a saved attempt to the few fields the numbers need. */
const toRecord = (attempt, birthDates) => ({
  day: dayOf(attempt.createdAt),
  level: attempt.level,
  ageBand: ageBandOn(birthDates.get(String(attempt.childId)), attempt.createdAt),
  decision: attempt.result.decision,
  processingMs: attempt.result.processingMs,
  model: attempt.result.model,
  modelVersion: attempt.result.modelVersion,
  aiFailure: attempt.aiFailure ?? null,
});

/** What teachers decided on the notes of one source. */
function decisionsOf(notes) {
  const count = (decision) => notes.filter((n) => n.decision === decision).length;
  return {
    decided: notes.length,
    correct: count("correct"),
    needsPractice: count("needs_practice"),
    poorAudio: count("poor_audio"),
  };
}

/** The statistics of a window from statsWindow. */
export async function computeAiStats(window, now = new Date()) {
  const inWindow = { $gte: window.start, $lt: window.end };
  const fields =
    "childId level createdAt result.decision result.processingMs result.model result.modelVersion aiFailure";

  const [ayatSaved, wordsSaved, opened, decided, openNow] = await Promise.all([
    QuranAttempt.find({ createdAt: inWindow }).select(fields).lean(),
    ArabicAttempt.find({ stage: "words", result: { $ne: null }, createdAt: inWindow })
      .select(fields)
      .lean(),
    TeacherNote.find({ createdAt: inWindow }).select("source createdAt").lean(),
    TeacherNote.find({ decidedAt: inWindow }).select("source decision createdAt decidedAt").lean(),
    TeacherNote.countDocuments({ status: "open" }),
  ]);

  // Only the dates of birth, to place each attempt in the child's age band on that day
  const childIds = [...new Set([...ayatSaved, ...wordsSaved].map((a) => String(a.childId)))];
  const children = await Child.find({ _id: { $in: childIds } })
    .select("dateOfBirth")
    .lean();
  const birthDates = new Map(children.map((c) => [String(c._id), c.dateOfBirth]));

  const ayat = ayatSaved.map((a) => toRecord(a, birthDates));
  const words = wordsSaved.map((a) => toRecord(a, birthDates));

  const hours = decided.map((n) => (n.decidedAt - n.createdAt) / HOUR_MS).sort((a, b) => a - b);
  const reviewSample = decisionsOf(decided.filter((n) => n.source === "review_sample"));

  const onDay = (list, day) => list.filter((item) => item.day === day);
  const openedDays = opened.map((n) => ({ day: dayOf(n.createdAt) }));

  return aiStatsSchema.parse({
    statsVersion: AI_STATS_VERSION,
    from: window.from,
    to: window.to,
    generatedAt: now.toISOString(),
    minGroupSize: AI_STATS_MIN_GROUP_SIZE,
    ayat: {
      total: groupStats(ayat),
      byLevel: RECITATION_LEVELS.map((level) => ({
        level,
        ...groupStats(ayat.filter((r) => r.level === level)),
      })),
      byAgeBand: byAgeBand(ayat),
      byModel: byModel(ayat),
    },
    words: {
      total: groupStats(words),
      byAgeBand: byAgeBand(words),
      byModel: byModel(words),
    },
    escalations: {
      opened: opened.length,
      openedBySource: Object.fromEntries(
        AI_STATS_NOTE_SOURCES.map((s) => [s, opened.filter((n) => n.source === s).length]),
      ),
      decided: decided.length,
      openNow,
      hoursToDecision:
        hours.length < AI_STATS_MIN_GROUP_SIZE
          ? null
          : { p50: round(percentile(hours, 0.5), 1), p95: round(percentile(hours, 0.95), 1) },
    },
    teacherAgreement: {
      uncertainAyat: decisionsOf(decided.filter((n) => n.source === "uncertain_ayah")),
      reviewSample: {
        ...reviewSample,
        missedErrorRate: rateOf(
          reviewSample.needsPractice,
          reviewSample.correct + reviewSample.needsPractice,
        ),
      },
    },
    days: window.days.map((day) => {
      const dayAyat = onDay(ayat, day);
      const dayWords = onDay(words, day);
      return {
        date: day,
        ayatAttempts: dayAyat.length,
        ayatUncertain: dayAyat.filter((r) => r.decision === "uncertain").length,
        wordAttempts: dayWords.length,
        wordUncertain: dayWords.filter((r) => r.decision === "uncertain").length,
        fallbacks: [...dayAyat, ...dayWords].filter((r) => r.aiFailure).length,
        escalationsOpened: onDay(openedDays, day).length,
      };
    }),
  });
}
