import {
  AI_STATS_MIN_GROUP_SIZE,
  AI_STATS_AGE_BANDS,
  AI_STATS_FAILURES,
  AI_STATS_NOTE_SOURCES,
  RECITATION_LEVELS,
} from "@tibyan/contracts";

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

// Group Quran attempts by recitation level.
function summarizeByLevel(attempts) {
  return RECITATION_LEVELS.map((level) => ({
    level,
    ...summarizeAttempts(attempts.filter((attempt) => attempt.level === level)),
  }));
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
export function summarizeAyat(attempts, ageBands) {
  return {
    total: summarizeAttempts(attempts),
    byLevel: summarizeByLevel(attempts),
    byAgeBand: summarizeByAgeBand(attempts, ageBands),
    byModel: summarizeByModel(attempts),
  };
}

// Build Arabic word statistics.
export function summarizeWords(attempts, ageBands) {
  return {
    total: summarizeAttempts(attempts),
    byAgeBand: summarizeByAgeBand(attempts, ageBands),
    byModel: summarizeByModel(attempts),
  };
}

// Calculate escalation statistics.
export function summarizeEscalations(openedNotes, decidedNotes, openNow) {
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
export function summarizeTeacherAgreement(decidedNotes) {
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
