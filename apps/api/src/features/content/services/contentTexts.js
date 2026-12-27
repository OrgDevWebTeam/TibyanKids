// Every sentence of a piece of content in English and Arabic, side by side. The author writes one
// language and the translation service the other, so the reviewer reads both here and corrects them
// before children see it. Pure: no database.
import { EDITOR_LIMITS } from "./editorLimits.js";
import { PLANET_TEXT_MAX } from "./planetLessons.js";

const TITLE_MAX = 200;
const OPTION_MAX = 120;

/** One sentence: its key, where each language is kept, and how long it may be. */
function places(content, pkg) {
  const list = [["title", content, "title", "arabic.title", TITLE_MAX]];
  if (content.type === "task") {
    list.push(["taskText", content, "taskText", "arabic.taskText", EDITOR_LIMITS.taskTextLength]);
  }
  for (const key of ["faith.learns", "manners.situation", "manners.goodManner"]) {
    if (content.get(key.split(".")[0])) {
      list.push([key, content, `${key}.en`, `${key}.ar`, PLANET_TEXT_MAX]);
    }
  }
  if (content.type === "story") {
    (content.outcomes ?? []).forEach((_, at) =>
      list.push([
        `outcome.${at}`,
        content,
        `outcomes.${at}`,
        `arabic.outcomes.${at}`,
        EDITOR_LIMITS.outcomeLength,
      ]),
    );
  } else if (content.mission) {
    for (const key of ["mission.title", "mission.task"]) {
      list.push([key, content, `${key}.en`, `${key}.ar`, PLANET_TEXT_MAX]);
    }
  }
  const question = (key, at) => list.push([key, content, `${at}.en`, `${at}.ar`, PLANET_TEXT_MAX]);
  // Only the planet lessons' questions have both languages
  if (["faith", "character"].includes(content.material?.format)) {
    content.material.questions.forEach(({ choices }, index) => {
      question(`question.${index}`, `material.questions.${index}.prompt`);
      choices.forEach((_, place) =>
        question(
          `question.${index}.choice.${place}`,
          `material.questions.${index}.choices.${place}.label`,
        ),
      );
    });
  }
  if (pkg?.challenge?.prompt) {
    const at = "challenge";
    list.push([at, pkg, `${at}.prompt`, `${at}.arabicPrompt`, EDITOR_LIMITS.questionLength]);
    pkg.challenge.options.forEach((_, place) =>
      list.push([
        `challenge.choice.${place}`,
        pkg,
        `${at}.options.${place}.text`,
        `${at}.options.${place}.arabicText`,
        OPTION_MAX,
      ]),
    );
  }
  return list;
}

/** `[{ key, en, ar, max }]` in the order the form shows them. `pkg` is a story's package. */
export const textsOf = (content, pkg = null) =>
  places(content, pkg).map(([key, doc, en, ar, max]) => ({
    key,
    en: doc.get(en) ?? "",
    ar: doc.get(ar) ?? "",
    max,
  }));

/**
 * Writes the reviewer's wording into the documents, which the caller saves. Returns the names of
 * what changed, or null when a key is unknown or a text is too long.
 */
export function writeTexts(content, pkg, texts) {
  // One place for each outcome's Arabic, also for those not written yet
  if (content.type === "story" && content.outcomes?.length) {
    const arabic = content.arabic?.outcomes ?? [];
    content.set(
      "arabic.outcomes",
      content.outcomes.map((_, at) => arabic[at] ?? ""),
    );
  }
  const known = new Map(places(content, pkg).map((place) => [place[0], place]));
  const changed = [];
  for (const { key, en, ar } of texts) {
    const place = known.get(key);
    if (!place) return null;
    const [, doc, enPath, arPath, max] = place;
    if (en.length > max || ar.length > max) return null;
    if ((doc.get(enPath) ?? "") === en && (doc.get(arPath) ?? "") === ar) continue;
    doc.set(enPath, en);
    doc.set(arPath, ar);
    changed.push(key);
  }
  if (changed.length === 0) return changed;
  // A planet lesson's questions carry its title too, and a story its challenge question
  if (["faith", "character"].includes(content.material?.format)) {
    content.set("material.title", { en: content.title, ar: content.arabic?.title ?? "" });
    content.markModified("material");
  }
  // The package keeps the outcomes too, with what each counts toward
  if (pkg && content.type === "story" && pkg.outcomes.length === content.outcomes.length) {
    pkg.set("outcomes", [...content.outcomes]);
  }
  if (pkg?.challenge?.prompt && content.challenge) {
    content.set("challenge.question", pkg.challenge.prompt);
    content.set("arabic.challengeQuestion", pkg.challenge.arabicPrompt ?? null);
  }
  return changed;
}
