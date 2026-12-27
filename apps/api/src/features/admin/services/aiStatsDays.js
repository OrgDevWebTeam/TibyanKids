import { AI_STATS_MAX_DAYS, AI_STATS_DEFAULT_DAYS } from "@tibyan/contracts";

const DAY_MS = 24 * 60 * 60 * 1000;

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

// Build daily statistics, including days with no activity.
export function summarizeDays(range, ayatAttempts, wordAttempts, openedNotes) {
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
