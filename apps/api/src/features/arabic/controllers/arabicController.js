// The Arabic track of a child (BE-07, FR-ARB-001 to FR-ARB-003): letters, words, meanings and
// sentences. Every step is saved as an ArabicAttempt. Only a word or a sentence read aloud calls
// the AI (POST /v1/arabic/word, POST /v1/arabic/sentence).
import { assertPlanetOpen } from "../../progress/services/planetTime.js";
import mongoose from "mongoose";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import ArabicAttempt from "../models/ArabicAttempt.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { sendReadingToTeacher } from "../services/arabicReviews.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { rewardJustNow } from "../../progress/services/rewardService.js";
import {
  ARABIC,
  ARABIC_STAGES,
  QUESTIONS,
  filledSentence,
  findItem,
  gapQuestion,
  gapSentence,
  hearQuestion,
  itemsForApp,
  meaningOfWord,
  questionLetter,
  sentenceForApp,
  spellingOf,
  voiceOf,
} from "../services/arabicItems.js";
import { stageCodes, stageDays } from "../services/arabicOrder.js";
import { arabicItemsQuery } from "../validation/arabicValidation.js";
import { sendLetterRecording } from "./letterRecordingController.js";
import { COUNTED, isFinished, itemsOfTheDay, nextSet } from "../services/arabicDay.js";
import { arabicStage } from "../../progress/services/arabicStage.js";
import { dayOf, startOfDay } from "../../../shared/days.js";

// The child-safe message for a word result (packages/contracts/schemas/arabic_word_messages_v1.json).
// The app picks the male or female form from the child's gender.
export function wordMessageKey(outcome) {
  if (outcome.kind === "record_again" || outcome.result.quality !== "ok") {
    return "FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR";
  }
  if (outcome.result.decision === "accepted") return "FEEDBACK_ARABIC_WORD_CORRECT";
  // Not recognised, and also when the AI failed: FEEDBACK_ARABIC_WORD_DELAYED is not used in
  // self-practice until it is reworded (arabic-word-stage-feedback.md, Q5)
  return "FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT";
}

const show = (attempt) => ({
  id: attempt._id,
  stage: attempt.stage,
  itemCode: attempt.itemCode,
  correct: attempt.correct,
  choice: attempt.choice ?? null,
  decision: attempt.result?.decision ?? null,
  createdAt: attempt.createdAt,
});

async function myActiveChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }
  return child;
}

function itemOf(stage, req) {
  const item = findItem(stage, req.params.code);
  if (!item) throw new AppError(404, "Item not found");
  return item;
}

const sameStep = (childId, clientAttemptId) => ({
  childId,
  clientAttemptId: { $eq: String(clientAttemptId) },
});

/**
 * The step this clientAttemptId already saved, or null. The same id for another step is a 409.
 */
async function savedStep(child, req, stage, itemCode) {
  const saved = await ArabicAttempt.findOne(sameStep(child._id, req.body.clientAttemptId));
  if (saved && (saved.stage !== stage || saved.itemCode !== itemCode)) {
    throw new AppError(409, "clientAttemptId already used for another step");
  }
  return saved;
}

/** Saves a step once. A second save of the same step at the same moment gives the first one. */
async function saveStep(child, fields) {
  try {
    return await ArabicAttempt.create({ familyId: child.familyId, childId: child._id, ...fields });
  } catch (error) {
    if (error.code === 11000) {
      return ArabicAttempt.findOne(sameStep(child._id, fields.clientAttemptId));
    }
    throw error;
  }
}

const triesOn = (childId, stage, itemCode) =>
  ArabicAttempt.countDocuments({ childId, stage, itemCode: { $eq: itemCode }, ...COUNTED });

/** A word or a sentence already read right, or read TRIES times, is not read again (409). */
async function refuseFinishedReading(childId, stage, itemCode) {
  const same = { childId, stage, itemCode: { $eq: itemCode }, ...COUNTED };
  const accepted = Boolean(await ArabicAttempt.exists({ ...same, correct: true }));
  if (isFinished({ accepted, tries: await ArabicAttempt.countDocuments(same) })) {
    throw new AppError(409, "This item is finished");
  }
}

/** The answer to an unclear reading: read it again, with the tries so far. */
const recordAgain = async (res, attempt) =>
  res.status(200).json({
    status: "record_again",
    messageKey: "FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR",
    tries: await triesOn(attempt.childId, attempt.stage, attempt.itemCode),
  });

export async function listArabicItems(req, res) {
  const query = arabicItemsQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  await myActiveChild(req);
  res.status(200).json({
    status: "success",
    sample: ARABIC.sample,
    stage: query.data.stage,
    items: itemsForApp(query.data.stage),
  });
}

/** A letter seen and heard. The AI never scores a letter (D-017, FR-ARB-001). */
export async function completeLetter(req, res) {
  const child = await myActiveChild(req);
  const item = itemOf("letters", req);
  const saved = await savedStep(child, req, "letters", item.code);
  if (saved) return res.status(200).json({ status: "success", attempt: show(saved) });

  const attempt = await saveStep(child, {
    stage: "letters",
    itemCode: item.code,
    clientAttemptId: String(req.body.clientAttemptId),
    correct: true,
  });
  const reward = await rewardJustNow(child);
  res.status(201).json({ status: "success", attempt: show(attempt), reward });
}

/** A choice made. The answer is checked here and never sent to the app before. */
async function answerChoice(req, res, stage) {
  const child = await myActiveChild(req);
  const item = itemOf(stage, req);
  const choice = String(req.body.choice);
  if (!item.choices.some((c) => c.id === choice)) {
    return invalidInput(res, [{ path: ["choice"], message: "Not one of the choices" }]);
  }
  const saved = await savedStep(child, req, stage, item.code);
  if (saved) return res.status(200).json({ status: "success", attempt: show(saved) });

  const attempt = await saveStep(child, {
    stage,
    itemCode: item.code,
    clientAttemptId: String(req.body.clientAttemptId),
    choice,
    correct: choice === item.answer,
  });
  const reward = await rewardJustNow(child);
  res.status(201).json({ status: "success", attempt: show(attempt), reward });
}

export const answerMeaning = (req, res) => answerChoice(req, res, "meanings");

/**
 * A word or a sentence read aloud, checked by the AI (FR-ARB-002). The audio is stored only when a
 * teacher reviews it: the last try with no right one (arabicReviews.js).
 * `check` sends it to the AI service with what the child should have read.
 */
async function readAloud(req, res, stage, check) {
  const child = await myActiveChild(req);
  const item = itemOf(stage, req);

  const file = req.file;
  if (!file || file.size === 0 || !file.mimetype.startsWith("audio/")) {
    return invalidInput(res, [{ path: ["audio"], message: "An audio file is required" }]);
  }
  const saved = await savedStep(child, req, stage, item.code);
  if (saved?.unclear) return recordAgain(res, saved);
  if (saved) {
    return res.status(200).json({
      status: "success",
      attempt: show(saved),
      tries: await triesOn(child._id, stage, item.code),
    });
  }
  await refuseFinishedReading(child._id, stage, item.code);

  // The attempt's own id is the attemptId the AI service sees: no child or family id
  const attemptId = new mongoose.Types.ObjectId();
  const outcome = await check(req.app.locals.aiClient, item, {
    attemptId: attemptId.toString(),
    audio: { buffer: file.buffer, mimeType: file.mimetype },
  });

  // Unreadable or rejected audio: a try with no result, the audio never kept (VAL-014)
  if (outcome.kind === "record_again" || outcome.result.quality !== "ok") {
    const unclear = await saveStep(child, {
      _id: attemptId,
      stage,
      itemCode: item.code,
      clientAttemptId: String(req.body.clientAttemptId),
      correct: false,
      unclear: true,
    });
    return recordAgain(res, unclear);
  }
  if (outcome.kind === "fallback") {
    // Ids and the reason only: never audio or child data in logs
    console.warn(
      `AI ${stage} check failed (${outcome.failure}) for attempt ${attemptId}: uncertain`,
    );
  }

  const { model, modelVersion, decision, quality, processingMs } = outcome.result;
  const attempt = await saveStep(child, {
    _id: attemptId,
    stage,
    itemCode: item.code,
    clientAttemptId: String(req.body.clientAttemptId),
    correct: decision === "accepted",
    result: { model, modelVersion, decision, quality, processingMs },
    aiFailure: outcome.kind === "fallback" ? outcome.failure : null,
  });
  // How many times the child read it: after TRIES the app moves on (arabicDay.js)
  const tries = await triesOn(child._id, stage, item.code);
  // Not when the same try was saved by another request at the same moment
  if (attempt._id.equals(attemptId)) await sendReadingToTeacher(attempt, tries, file);
  res.status(201).json({
    status: "success",
    attempt: show(attempt),
    messageKey: wordMessageKey(outcome),
    ...(decision === "accepted" ? {} : { marks: marksOf(outcome.result.findings) }),
    tries,
    reward: await rewardJustNow(child),
  });
}

/**
 * What the app marks after a reading that was not the item: the sentence's words and the word's
 * letters not heard as written, counted from 0 as the app shows them. Positions only: what the AI
 * heard never leaves the AI service.
 */
function marksOf(findings) {
  const words = new Set();
  const letters = new Set();
  for (const finding of findings) {
    if (finding.letterIndexes) {
      for (const index of finding.letterIndexes) letters.add(index - 1);
    } else {
      words.add(finding.wordIndex - 1);
    }
  }
  return { words: [...words].sort((a, b) => a - b), letters: [...letters].sort((a, b) => a - b) };
}

/** A word read aloud: checked by the AI word check (FR-ARB-002). */
export const readWord = (req, res) =>
  readAloud(req, res, "words", (ai, word, request) =>
    ai.checkWord({ ...request, expectedWord: word.word }),
  );

/** A sentence read aloud, its gap filled: checked by the AI sentence check, word by word. */
export const readSentence = (req, res) =>
  readAloud(req, res, "sentences", (ai, sentence, request) =>
    ai.checkSentence({ ...request, expectedSentence: sentence.sentence }),
  );

/** What the child has done in each stage: the items done (correct once at least) and the tries. */
export async function getArabicProgress(req, res) {
  const child = await myActiveChild(req);
  const attempts = await ArabicAttempt.find({ childId: child._id })
    .select("stage itemCode correct teacherDecision")
    .lean();

  const progress = {};
  for (const stage of ARABIC_STAGES) {
    const codes = new Set(await stageCodes(stage));
    const mine = attempts.filter((a) => a.stage === stage && codes.has(a.itemCode));
    progress[stage] = {
      items: codes.size,
      done: new Set(
        mine.filter((a) => a.correct || a.teacherDecision === "accepted").map((a) => a.itemCode),
      ).size,
      tries: mine.length,
    };
  }
  res.status(200).json({ status: "success", sample: ARABIC.sample, progress });
}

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

/**
 * A question answered. One the content team wrote inside a letter: right when the choice is its
 * answer. "Which letter do you hear?": right when the choice is the letter whose sound played.
 * "Which word fills the gap?": right when the choice is the sentence's word; then the answer holds
 * the whole sentence, for the child to read.
 */
export async function answerQuestion(req, res) {
  if (findItem(QUESTIONS, req.params.code)) return answerChoice(req, res, QUESTIONS);
  const child = await myActiveChild(req);
  const letter = questionLetter(req.params.code);
  const sentence = gapSentence(req.params.code);
  if (!letter && !sentence) throw new AppError(404, "Item not found");
  const itemCode = letter ? `Q-HEAR-${letter.code.slice(2)}` : `Q-GAP-${sentence.code.slice(2)}`;
  const choice = String(req.body.choice);
  if (!findItem(letter ? "letters" : "words", choice)) {
    const message = letter ? "Not one of the letters" : "Not one of the words";
    return invalidInput(res, [{ path: ["choice"], message }]);
  }
  const answer = letter ? letter.code : sentence.wordCode;
  const filled = (correct) => (sentence && correct ? { filled: filledSentence(sentence) } : {});

  const saved = await savedStep(child, req, QUESTIONS, itemCode);
  if (saved) {
    return res
      .status(200)
      .json({ status: "success", attempt: show(saved), ...filled(saved.correct) });
  }

  const attempt = await saveStep(child, {
    stage: QUESTIONS,
    itemCode,
    clientAttemptId: String(req.body.clientAttemptId),
    choice,
    correct: choice === answer,
  });
  const reward = await rewardJustNow(child);
  res
    .status(201)
    .json({ status: "success", attempt: show(attempt), reward, ...filled(attempt.correct) });
}
