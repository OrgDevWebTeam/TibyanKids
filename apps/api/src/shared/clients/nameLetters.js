// A voice can read a name only in its own letters: an Arabic name gets no English clip, and the
// other way round. Arabic: the letters and their vowel marks. English: the Latin letters.
const LETTERS = {
  ar: /^[\u0621-\u063A\u0641-\u0652 ]+$/,
  en: /^[A-Za-z][A-Za-z' -]*$/,
};

/** True when the voice for this language can say this name. */
export function canSay(name, language) {
  return LETTERS[language].test(name.trim());
}
