import { LETTERS, SENTENCES } from "./arabicItems.js";

// "Which letter do you hear?": one question for each letter, Q-HEAR-<the letter's code>
const HEAR = "Q-HEAR-";

/** The letter a question asks for, or undefined. The code comes from the URL, so it is text. */
export function questionLetter(questionCode) {
  const text = String(questionCode);
  return text.startsWith(HEAR) ? LETTERS.get(`L-${text.slice(HEAR.length)}`) : undefined;
}

const PROMPT = {
  male: { ar: "استمع… أي حرف تسمع؟", en: "Listen… which letter do you hear?" },
  female: { ar: "استمعي… أي حرف تسمعين؟", en: "Listen… which letter do you hear?" },
};

/**
 * A letter's question: its sound plays, and the child picks it among `choices` (letters). Each
 * choice's id is its letter's code, so the API can mark it; the app shows them in a new order.
 */
export function hearQuestion(letter, choices, { soundUrl, girl }) {
  return {
    code: `${HEAR}${letter.code.slice(2)}`,
    prompt: girl ? PROMPT.female : PROMPT.male,
    ...(soundUrl ? { audioUrl: soundUrl } : {}),
    choices: choices.map((choice) => ({
      id: choice.code,
      ar: `حرف ال${choice.name.ar} ${choice.letter}`,
      en: `${choice.name.en} ${choice.letter}`,
    })),
  };
}

// "Which word fills the gap?": one question for each sentence, Q-GAP-<the sentence's code>
const GAP = "Q-GAP-";

/** The sentence a gap question is about, or undefined. The code comes from the URL, so it is text. */
export function gapSentence(questionCode) {
  const text = String(questionCode);
  return text.startsWith(GAP) ? SENTENCES.get(`S-${text.slice(GAP.length)}`) : undefined;
}

const GAP_PROMPT = {
  male: { ar: "اختر الكلمة التي تكمل الجملة", en: "Choose the word that completes the sentence" },
  female: {
    ar: "اختاري الكلمة التي تكمل الجملة",
    en: "Choose the word that completes the sentence",
  },
};

/**
 * A sentence's gap question: the child picks the word that fills it among `choices` (words). Each
 * choice's id is its word's code, so the API can mark it; the app shows them in a new order.
 */
export function gapQuestion(sentence, choices, { girl }) {
  return {
    code: `${GAP}${sentence.code.slice(2)}`,
    prompt: girl ? GAP_PROMPT.female : GAP_PROMPT.male,
    // The tile shows the Arabic word in both interface languages: it is what fills the gap
    choices: choices.map((word) => ({ id: word.code, ar: word.word, en: word.word })),
  };
}

export const filledSentence = ({ sentence, en }) => ({ sentence, en });
