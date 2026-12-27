import { useEffect, useRef, useState } from "react";
import { type Locale } from "@/shared/i18n/config";
import { apiRequest } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { type MissionForm } from "./add-content";
import { type PlanetForm } from "./add-planet";
import { type StoryForm, type StoryMission } from "./add-story";
import { type EditorForm } from "./story-editor";

// The author writes in the language they use the app in; the API's translator writes the other one
// when the form is saved, and a Review admin checks both (docs/contracts/content-translation.md).
// A form always holds both languages. Only the one being written shows, unless the translator is
// off or a saved draft has a text in the other language alone: then both show, as before.

/** One text of a form in both languages, and the most characters the API keeps of it. */
export type Pair = { en: string; ar: string; max: number };

/** Whether nothing is written. */
const blank = (text: string) => text.trim() === "";
/** The other language. */
const otherOf = (lang: Locale): Locale => (lang === "en" ? "ar" : "en");

/** Translations we already have: a text in the written language, and each way it was translated. */
export type Known = Map<string, string[]>;

/** Keeps a translation, so it is not asked for twice. */
export function remember(known: Known, source: string, translation: string) {
  if (blank(source) || blank(translation)) return;
  const all = known.get(source.trim()) ?? [];
  if (!all.includes(translation.trim())) known.set(source.trim(), [...all, translation.trim()]);
}

/** Every text that has no translation yet, each once. */
export const untranslated = (pairs: readonly Pair[], lang: Locale, known: Known) => [
  ...new Set(pairs.map((pair) => pair[lang].trim()).filter((text) => text && !known.has(text))),
];

/** The other language of every text. */
export function filled(pairs: readonly Pair[], lang: Locale, known: Known): Pair[] {
  // A translation that still belongs to its text stays, so a reviewer's correction is kept
  const other = otherOf(lang);
  return pairs.map((pair) => {
    const ways = known.get(pair[lang].trim()) ?? [];
    const now = pair[other].trim();
    const next = ways.includes(now) ? now : (ways[0] ?? "");
    return { ...pair, [other]: next.slice(0, pair.max) };
  });
}

/** Something is written only in the language that would not show. */
export const halfWritten = (pairs: readonly Pair[], lang: Locale) =>
  pairs.some((pair) => blank(pair[lang]) && !blank(pair[otherOf(lang)]));

/** How to read a form's texts and put them back. */
export type FormWords<Form> = {
  read: (form: Form) => Pair[];
  write: (form: Form, pairs: readonly Pair[]) => Form;
};

// Each form's texts in one fixed order: `write` takes them back in the order `read` gave them.
const taker = (pairs: readonly Pair[]) => {
  let at = 0;
  return () => pairs[at++] ?? { en: "", ar: "", max: 0 };
};
/** Only the two texts. */
const plain = ({ en, ar }: Pair) => ({ en, ar });

export const MISSION_WORDS: FormWords<MissionForm> = {
  read: (form) => [
    { en: form.title, ar: form.arabicTitle, max: 200 },
    { en: form.taskText, ar: form.arabicTask, max: 500 },
  ],
  write: (form, pairs) => {
    const take = taker(pairs);
    const title = take();
    const task = take();
    return {
      ...form,
      title: title.en,
      arabicTitle: title.ar,
      taskText: task.en,
      arabicTask: task.ar,
    };
  },
};

export const PLANET_WORDS: FormWords<PlanetForm> = {
  read: (form) => [
    { en: form.title, ar: form.arabicTitle, max: 200 },
    ...[form.learns, form.situation, form.goodManner].map((words) => ({ ...words, max: 500 })),
    ...form.questions.flatMap((question) =>
      [question.prompt, ...question.choices].map((words) => ({ ...words, max: 500 })),
    ),
    { ...form.mission.title, max: 200 },
    { ...form.mission.does, max: 500 },
  ],
  write: (form, pairs) => {
    const take = taker(pairs);
    const title = take();
    return {
      ...form,
      title: title.en,
      arabicTitle: title.ar,
      learns: plain(take()),
      situation: plain(take()),
      goodManner: plain(take()),
      questions: form.questions.map((question) => ({
        ...question,
        prompt: plain(take()),
        choices: question.choices.map(() => plain(take())),
      })),
      mission: { ...form.mission, title: plain(take()), does: plain(take()) },
    };
  },
};

/** The task's texts in both languages. */
const missionPairs = (mission: StoryMission): Pair[] => [
  { en: mission.title, ar: mission.arabicTitle, max: 200 },
  { en: mission.does, ar: mission.arabicDoes, max: 500 },
];
/** The task with these texts. */
const missionWith = <Kind extends StoryMission>(mission: Kind, take: () => Pair): Kind => {
  const title = take();
  const does = take();
  return {
    ...mission,
    title: title.en,
    arabicTitle: title.ar,
    does: does.en,
    arabicDoes: does.ar,
  };
};

export const STORY_WORDS: FormWords<StoryForm> = {
  read: (form) => [
    { en: form.title, ar: form.arabicTitle, max: 200 },
    { en: form.challenge.question, ar: form.challenge.arabicQuestion, max: 300 },
    ...form.challenge.choices.map((choice) => ({
      en: choice.text,
      ar: choice.arabicText,
      max: 120,
    })),
    ...missionPairs(form.mission),
    ...missionPairs(form.second),
    ...form.outcomes.map((outcome) => ({ en: outcome.text, ar: outcome.arabicText, max: 200 })),
  ],
  write: (form, pairs) => {
    const take = taker(pairs);
    const title = take();
    const question = take();
    return {
      ...form,
      title: title.en,
      arabicTitle: title.ar,
      challenge: {
        ...form.challenge,
        question: question.en,
        arabicQuestion: question.ar,
        choices: form.challenge.choices.map(() => {
          const choice = take();
          return { text: choice.en, arabicText: choice.ar };
        }),
      },
      mission: missionWith(form.mission, take),
      second: missionWith(form.second, take),
      outcomes: form.outcomes.map((outcome) => {
        const words = take();
        return { ...outcome, text: words.en, arabicText: words.ar };
      }),
    };
  },
};

export const EDITOR_WORDS: FormWords<EditorForm> = {
  read: (form) => [
    { en: form.title, ar: form.arabicTitle, max: 200 },
    { en: form.question, ar: form.arabicQuestion, max: 300 },
    ...missionPairs(form.mission),
    ...missionPairs(form.second),
  ],
  write: (form, pairs) => {
    const take = taker(pairs);
    const title = take();
    const question = take();
    return {
      ...form,
      title: title.en,
      arabicTitle: title.ar,
      question: question.en,
      arabicQuestion: question.ar,
      mission: missionWith(form.mission, take),
      second: missionWith(form.second, take),
    };
  },
};

/** The Arabic key of each English one, in what the forms list as missing. */
const ARABIC_KEYS: Record<string, string> = {
  title: "arabicTitle",
  taskText: "arabicTask",
  learns: "learnsAr",
  situation: "situationAr",
  goodManner: "goodMannerAr",
  challengeQuestion: "challengeArabicQuestion",
  challengeChoices: "challengeArabicChoices",
  missionTitle: "missionArabicTitle",
  missionDoes: "missionArabicDoes",
  secondTitle: "secondArabicTitle",
  secondDoes: "secondArabicDoes",
};
const ENGLISH_KEYS = Object.fromEntries(Object.entries(ARABIC_KEYS).map(([en, ar]) => [ar, en]));

/** What is missing, named by the language that shows, each once. */
export function onSide<Key extends string>(keys: readonly Key[], lang: Locale): Key[] {
  const names = lang === "ar" ? ARABIC_KEYS : ENGLISH_KEYS;
  return [...new Set(keys.map((key) => (names[key] ?? key) as Key))];
}

/** The form as if its other language were written too: to find what the author has left out. */
export function mirrored<Form>(form: Form, words: FormWords<Form>, lang: Locale): Form {
  return words.write(
    form,
    words.read(form).map((pair) => ({ ...pair, en: pair[lang], ar: pair[lang] })),
  );
}

export type Completed<Form> = { ok: true; form: Form } | { ok: false; both: boolean };

/** At most this many texts go in one request (the API's limit). */
const MOST_TEXTS = 200;

/** Lets the author write one language, and translates the other. */
export function useOneLanguage<Form>(
  lang: Locale,
  words: FormWords<Form>,
  start: Form,
  setForm: (change: (form: Form) => Form) => void,
) {
  // `both`: the two languages show now, as the translation did not come
  const [both, setBoth] = useState<"off" | "half" | null>(
    halfWritten(words.read(start), lang) ? "half" : null,
  );
  const known = useRef<Known | null>(null);
  if (known.current === null) {
    known.current = new Map();
    for (const pair of words.read(start)) {
      remember(known.current, pair[lang], pair[otherOf(lang)]);
    }
  }

  // Asked once, so an author whose server has no translator sees both languages from the start
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void apiRequest<{ available: boolean }>("/api/v1/content/translate", {
      token: session.token,
    }).then((result) => {
      if (live && result.ok && !result.data.available) setBoth((now) => now ?? "off");
    });
    return () => {
      live = false;
    };
  }, []);

  const one = both === null;

  function check<Key extends string>(form: Form, problems: (form: Form) => readonly Key[]): Key[] {
    return one ? onSide(problems(mirrored(form, words, lang)), lang) : [...problems(form)];
  }

  async function complete(token: string, form: Form): Promise<Completed<Form>> {
    if (!one) return { ok: true, form };
    const seen = known.current ?? new Map<string, string[]>();
    const texts = untranslated(words.read(form), lang, seen);
    for (let at = 0; at < texts.length; at += MOST_TEXTS) {
      const part = texts.slice(at, at + MOST_TEXTS);
      const result = await apiRequest<{ texts: string[] }>("/api/v1/content/translate", {
        token,
        method: "POST",
        body: { from: lang, to: otherOf(lang), texts: part },
      });
      if (!result.ok) {
        // Nothing reached the server, or the login ended: saving would fail too
        if (!result.error.status || result.error.status === 401) {
          return { ok: false, both: false };
        }
        // Changed texts lose their old translation, so nothing wrong is left beside them
        setForm((now) => words.write(now, filled(words.read(now), lang, seen)));
        setBoth("off");
        return { ok: false, both: true };
      }
      part.forEach((text, index) => remember(seen, text, result.data.texts[index] ?? ""));
    }
    return { ok: true, form: words.write(form, filled(words.read(form), lang, seen)) };
  }

  return { one, why: both, check, complete };
}
