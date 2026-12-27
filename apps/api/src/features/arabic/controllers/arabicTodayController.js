import { assertPlanetOpen } from "../../progress/services/planetTime.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import ArabicAttempt from "../models/ArabicAttempt.js";
import {
  findItem,
  meaningOfWord,
  sentenceForApp,
  spellingOf,
  voiceOf,
} from "../services/arabicItems.js";
import { filledSentence, gapQuestion, hearQuestion } from "../services/arabicQuestions.js";
import { stageDays } from "../services/arabicOrder.js";
import { sendLetterRecording } from "./letterRecordingController.js";
import { COUNTED, isFinished, itemsOfTheDay, nextSet } from "../services/arabicDay.js";
import { arabicStage } from "../../progress/services/arabicStage.js";
import { dayOf, startOfDay } from "../../../shared/days.js";
import { myActiveChild } from "./arabicController.js";

// Ismail's recordings of each letter: its name ("baa") and its sound with fatha ("ba")
const RECORDINGS = { name: "asmaa_al_huruf", sound: "aswat_al_huruf" };

/**
 * Where the app plays a letter's recording. A letter the content admin added always has its own; the
 * app's are null while the API has none (LETTER_AUDIO_DIR).
 */
export const letterAudioUrl = (letter, kind) =>
  letter.recorded || config.letterAudioDir ? `/api/v1/arabic/letters/${letter.code}/${kind}` : null;

/**
 * One recording of a letter: its name or its sound. No sign-in, as for the Quran recitation: an
 * <audio> element cannot send one, and the file holds no family data. Only the file names of the
 * content file can be served, never a name from the request.
 */
export async function playLetterAudio(req, res, next) {
  const letter = findItem("letters", req.params.code);
  const kind = String(req.params.kind);
  if (!letter || !Object.hasOwn(RECORDINGS, kind)) throw new AppError(404, "Not found");
  // no-cache: the player asks each time whether the content admin replaced it
  if (letter.recorded) return sendLetterRecording(req, res, letter.code, "no-cache");
  if (!config.letterAudioDir) throw new AppError(404, "The letter recordings are not available");

  res.sendFile(
    `${RECORDINGS[kind]}/${letter.audio}_${kind}.mp3`,
    {
      root: config.letterAudioDir,
      dotfiles: "deny",
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        // The web app is on another address in development
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    },
    (error) => {
      if (!error) return;
      if (error.code === "ENOENT" || error.status === 404) {
        if (!res.headersSent) {
          res.set("Cache-Control", "no-store");
          res.status(404).json({ status: "fail", message: "The recording is missing" });
        }
        return;
      }
      next(error);
    },
  );
}

/** How many choices a question offers: the item's own and two others. */
const CHOICES = 3;

/**
 * The codes of today's question choices: today's, and, on a day with fewer than three, those
 * just before them in the level's order (or just after, at its start).
 */
function choiceCodes(todayCodes, codes) {
  const first = codes.indexOf(todayCodes[0]);
  const missing = Math.max(0, CHOICES - todayCodes.length);
  const before = codes.slice(Math.max(0, first - missing), first);
  const after = codes
    .filter((itemCode) => !todayCodes.includes(itemCode))
    .slice(first, first + missing - before.length);
  return [...before, ...todayCodes, ...after];
}

/**
 * Three choices among the day's: the item's own and the next two (round the end), in the day's
 * order, so the right one is not always first.
 */
const threeFrom = (choices, own) =>
  [0, 1, 2]
    .map((step) => (own + step) % choices.length)
    .sort((a, b) => a - b)
    .map((index) => choices[index]);

/** When today started for families (FAMILY_TIME_ZONE). */
export const todayStarts = () =>
  startOfDay(dayOf(new Date(), settings.timeZone), settings.timeZone);

/** `start`: the day's task, by what was finished before it. Without it, the planet's set now. */
const setOf = (sets, finished, start) => (start ? itemsOfTheDay : nextSet)(sets, finished);

/** The set's letters: each with its recordings and its question among the set's letters. */
async function lettersOf(child, start) {
  const finished = await ArabicAttempt.find({ childId: child._id, stage: "letters", correct: true })
    .select("itemCode createdAt")
    .lean();
  const before = new Set(
    finished.filter((a) => !start || a.createdAt < start).map((a) => a.itemCode),
  );
  const done = new Set(finished.map((a) => a.itemCode));

  const days = await stageDays("letters");
  const codes = setOf(days, before, start);
  const choices = codes.length > 0 ? choiceCodes(codes, days.flat()) : [];
  const girl = child.gender === "female";
  return codes.map((itemCode) => {
    const letter = findItem("letters", itemCode);
    const soundUrl = letterAudioUrl(letter, "sound");
    return {
      code: letter.code,
      letter: letter.letter,
      name: letter.name,
      ...(soundUrl ? { audioUrl: soundUrl, nameAudioUrl: letterAudioUrl(letter, "name") } : {}),
      questions: [
        hearQuestion(
          letter,
          threeFrom(choices, choices.indexOf(itemCode)).map((c) => findItem("letters", c)),
          { soundUrl, girl },
        ),
      ],
      finished: done.has(itemCode),
    };
  });
}

/** Each word's readings: whether one was right, and how many there were. */
function readings(attempts) {
  const byWord = new Map();
  for (const { itemCode, correct } of attempts) {
    const word = byWord.get(itemCode) ?? { accepted: false, tries: 0 };
    word.accepted ||= correct;
    word.tries += 1;
    byWord.set(itemCode, word);
  }
  return byWord;
}

/**
 * The set's words: each with its letters (to spell it by their names), its meaning question and how
 * many times the child read it.
 */
async function wordsOf(child, start) {
  const attempts = await ArabicAttempt.find({ childId: child._id, stage: "words", ...COUNTED })
    .select("itemCode correct createdAt")
    .lean();
  const earlier = readings(attempts.filter((a) => !start || a.createdAt < start));
  const all = readings(attempts);
  const before = new Set([...earlier].filter(([, word]) => isFinished(word)).map(([c]) => c));

  const codes = setOf(await stageDays("words"), before, start);
  return codes.map((itemCode) => {
    const { code: wordCode, word, meaning } = findItem("words", itemCode);
    const read = all.get(itemCode) ?? { accepted: false, tries: 0 };
    return {
      code: wordCode,
      word,
      meaning,
      ...voiceOf(wordCode),
      letters: spellingOf(word).map((letter) => ({
        code: letter.code,
        letter: letter.letter,
        name: letter.name,
        ...(letterAudioUrl(letter, "name") ? { nameAudioUrl: letterAudioUrl(letter, "name") } : {}),
      })),
      ...(meaningOfWord(wordCode) ? { meaningQuestion: meaningOfWord(wordCode) } : {}),
      tries: read.tries,
      finished: isFinished(read),
    };
  });
}

/**
 * The set's sentences: each with its gap question among three of the set's words, and how many times
 * the child read it. The word that fills the gap comes only with a right answer (answerQuestion).
 */
async function sentencesOf(child, start) {
  const attempts = await ArabicAttempt.find({ childId: child._id, stage: "sentences", ...COUNTED })
    .select("itemCode correct createdAt")
    .lean();
  const earlier = readings(attempts.filter((a) => !start || a.createdAt < start));
  const all = readings(attempts);
  const before = new Set([...earlier].filter(([, read]) => isFinished(read)).map(([c]) => c));

  const days = await stageDays("sentences");
  const codes = setOf(days, before, start);
  // The day's sentences, and those next to them on a short day: their words are the choices
  const pool = codes.length > 0 ? choiceCodes(codes, days.flat()) : [];
  const girl = child.gender === "female";
  return codes.map((itemCode) => {
    const sentence = findItem("sentences", itemCode);
    const read = all.get(itemCode) ?? { accepted: false, tries: 0 };
    // Three words: this sentence's and the next two of the day's (round the end)
    const choices = threeFrom(pool, pool.indexOf(itemCode)).map((c) =>
      findItem("words", findItem("sentences", c).wordCode),
    );
    return {
      ...sentenceForApp(sentence),
      ...voiceOf(itemCode),
      question: gapQuestion(sentence, choices, { girl }),
      tries: read.tries,
      finished: isFinished(read),
      // Once it was read, the app may show it whole again (a resumed day)
      ...(read.tries > 0 ? filledSentence(sentence) : {}),
    };
  });
}

/**
 * What the Arabic planet teaches now (arabicDay.js): the child's level and its next set of items,
 * each with whether it is finished. No daily limit: with a set finished, the next one comes, and the
 * list is empty once the level's items are all finished. Before placement the level is null and there are no items: the app sends the child
 * to the placement test first.
 */
export async function getArabicToday(req, res) {
  const child = await myActiveChild(req);
  await assertPlanetOpen(child, "arabic");
  const level = await arabicStage(child);
  res.status(200).json({ status: "success", level, items: await itemsOf(child, level) });
}

async function itemsOf(child, level, start = null) {
  if (level === "letters") return lettersOf(child, start);
  if (level === "words") return wordsOf(child, start);
  if (level === "sentences") return sentencesOf(child, start);
  return [];
}

/** The day's Arabic task at a level: one set, whatever more the child does on the planet. */
export const arabicItemsToday = (child, level) => itemsOf(child, level, todayStarts());
