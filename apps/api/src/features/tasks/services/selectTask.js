// Rule-based Family Loop task selection (KAN-34). Rules: docs/adr/0008-rule-based-mission-selection.md
//
// A pure function: no database, no model, no randomness, no clock. The same inputs always give the
// same task, and every answer says which rule chose it (reasonRule), so a parent or teacher can
// see why. It reads only an age band, levels, competency codes and statuses, and content ids: never
// a name, a date of birth or free text.

import { levelIndex, levelName } from "../../content/services/contentLevels.js";
import { recitationLevelFor } from "../../quran/services/quranPlan.js";
import { bandsOf } from "./contentLinking.js";

export const RULES_VERSION = "1.0";

// ADR-0008 §2 (values proposed, to confirm with Ola and Mohammad)
export const AGE_BAND_RULES = Object.freeze({
  "6-8": Object.freeze({ maxMinutes: 10 }),
  "9-11": Object.freeze({ maxMinutes: 15 }),
  "12-14": Object.freeze({ maxMinutes: 20 }),
});

// Domains where the child has a level (Child.quranLevel, Child.arabicLevel)
const LEVELLED_DOMAINS = new Set(["quran", "arabic"]);

export const STATUSES = Object.freeze(["not_assessed", "practising", "needs_practice", "achieved"]);

// ADR-0008 §3 step 2: the most urgent status of a task's competencies gives its rank
const URGENCY = [
  { status: "needs_practice", rank: 2, reasonRule: "RULE_NEEDS_PRACTICE" },
  { status: "not_assessed", rank: 3, reasonRule: "RULE_NOT_ASSESSED" },
  { status: "practising", rank: 4, reasonRule: "RULE_PRACTISING" },
];

function fitsLevel(task, levels) {
  const level = levels[task.domain];
  if (!LEVELLED_DOMAINS.has(task.domain) || level === undefined || level === null) {
    return true;
  }
  // At the child's level or one above: the child's 0-5 level read as a named one
  const child = levelIndex(recitationLevelFor(level));
  // A mission with no level fits every level
  if (!task.level) return true;
  const own = levelIndex(levelName(task.level));
  return own >= child && own <= child + 1;
}

function rankOf(task, competencyStatus, focusCompetency) {
  const codes = task.competencyCodes ?? [];
  if (focusCompetency && codes.includes(focusCompetency)) {
    return { rank: 1, reasonRule: "RULE_FOCUS", competencyCode: focusCompetency };
  }
  for (const { status, rank, reasonRule } of URGENCY) {
    const code = codes.find((c) => (competencyStatus[c] ?? "not_assessed") === status);
    if (code) return { rank, reasonRule, competencyCode: code };
  }
  return { rank: 5, reasonRule: "RULE_ALL_ACHIEVED", competencyCode: null };
}

// Lower rank first, then lower level, then shorter, then content id: an order that never changes
function compare(a, b) {
  return (
    a.rank - b.rank ||
    levelIndex(levelName(a.task.level)) - levelIndex(levelName(b.task.level)) ||
    (a.task.estimatedMinutes ?? 0) - (b.task.estimatedMinutes ?? 0) ||
    (a.task.id < b.task.id ? -1 : a.task.id > b.task.id ? 1 : 0)
  );
}

function answer(choice, reasonRule) {
  return {
    contentId: choice ? choice.task.id : null,
    reasonRule,
    competencyCode: choice ? choice.competencyCode : null,
    rulesVersion: RULES_VERSION,
  };
}

/**
 * Chooses today's task for one child (ADR-0008 §3).
 *
 * @param {object} input
 * @param {"6-8"|"9-11"|"12-14"} input.ageBand
 * @param {{quran?: number, arabic?: number}} [input.levels] Levels 0-5 per domain
 * @param {Record<string, string>} [input.competencyStatus] Status per competency code; missing = not_assessed
 * @param {Array<{id: string, ageBand: string, ageBands?: string[], domain: string, level: number, estimatedMinutes: number,
 *   competencyCodes: string[]}>} input.tasks Published tasks only; a
 *   mission may have no level and no estimatedMinutes
 * @param {string[]} [input.recentTaskIds] Newest first
 * @param {string} [input.domain] Only tasks of this domain
 * @param {string} [input.focusCompetency] For example the value of a wrong Asia & Sham answer
 * @returns {{contentId: string|null, reasonRule: string, competencyCode: string|null, rulesVersion: string}}
 */
export function selectTask({
  ageBand,
  levels = {},
  competencyStatus = {},
  tasks,
  recentTaskIds = [],
  domain,
  focusCompetency,
}) {
  const band = AGE_BAND_RULES[ageBand];
  if (!band) throw new TypeError(`Unknown age band: ${ageBand}`);
  for (const [code, status] of Object.entries(competencyStatus)) {
    if (!STATUSES.includes(status)) throw new TypeError(`Unknown status for ${code}: ${status}`);
  }

  // Step 1: filter. A task not written for the child's age band is never given.
  const ranked = tasks
    .filter(
      (m) =>
        (m.ageBands ?? [m.ageBand]).includes(ageBand) &&
        // A mission has no time: Ola's Add content does not ask for one
        (m.estimatedMinutes ?? 0) <= band.maxMinutes &&
        (!domain || m.domain === domain) &&
        fitsLevel(m, levels),
    )
    // Step 2: rank
    .map((task) => ({ task, ...rankOf(task, competencyStatus, focusCompetency) }))
    .sort(compare);

  if (ranked.length === 0) return answer(null, "RULE_NO_TASK");

  // Step 3: no repeats; if all were given recently, the one given longest ago
  const recent = new Map(recentTaskIds.map((id, index) => [id, index]));
  const fresh = ranked.find((r) => !recent.has(r.task.id));
  if (fresh) return answer(fresh, fresh.reasonRule);

  const oldest = ranked.reduce((a, b) => (recent.get(b.task.id) > recent.get(a.task.id) ? b : a));
  return answer(oldest, "RULE_REPEAT");
}

/**
 * Turns a published task Content document into the input selectTask() needs.
 * codeById maps a competency id (as a string) to its code.
 */
export function toTaskInput(content, codeById) {
  return {
    id: String(content._id),
    ageBand: content.ageBand,
    ageBands: bandsOf(content),
    domain: content.domain,
    level: content.level,
    estimatedMinutes: content.estimatedMinutes,
    competencyCodes: (content.competencies ?? [])
      .map((id) => codeById.get(String(id)))
      .filter(Boolean),
  };
}
