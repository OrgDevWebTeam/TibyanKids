# Placement test v2: one adaptive test for Arabic and Quran reading

- **Owner:** Ismail (AI 2: placement items, scoring, evaluation). **Reviewers:** Mohammad (product),
  Qussai (AI service), Osama (web, `childLevel.js`), Mousa and Maya (API), O-04 (Quran items).
- **Date:** 2026-12-20, on `main` at adb677e. **Status:** draft for review.
- **Replaces:** the sample questions of BE-05 (`packages/contracts/data/placement_items.json`,
  `sample: true`). The test flow, Assessment storage and the quest planet stay.
- **Prototype:** the team prototype page (claude.ai artifact "Placement test prototype").

## 1. Decision in one paragraph

A child takes one short test when they first enter the app: an Arabic part, a break, then a Quran
part. Each part starts with circle-the-answer questions that adapt to the child, then the child
reads aloud. The test is reading, never memorisation. It ends with one starting level for every
planet (beginner, intermediate or advanced): the lower of the two parts' levels. Reading the Quran
aloud decides the Quran part. The level is a starting point only: the teacher confirms the Quran and
Arabic level-ups as today, and a Quran reading that is not clear gives a provisional Quran level the
teacher confirms.

## 2. What the models can and cannot measure (constraints)

These facts from the repository shape the design. Each one ruled out a simpler idea.

| Fact                                                                                                                           | Source                                        | Consequence for the test                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The recitation check knows only the 25 prototype ayat: Al-Fatiha, Al-Kawthar, Al-Ikhlas, Al-Falaq, An-Nas                      | `PROTOTYPE_AYAT`, `reference_quran_text.json` | Phase 1 reads from these; less-memorised Juz Amma passages need reference data first (§8)   |
| Words read in the Quran are judged well (whisper-quran, threshold 0.95)                                                        | ADR-0011, week 7 report                       | Word errors decide the Quran level                                                          |
| A haraka finding at 0.98 or more is reliable; other quran-muaalem pronunciation findings matched the teacher about 1 time in 3 | taxonomy §2, policy v4                        | Only a sure haraka counts as a pronunciation error                                          |
| Of tajweed, only a missing qalqala is reliable (94%); ghunna and madd are not caught                                           | taxonomy §2                                   | Passages are chosen for qalqala; tajweed never lowers the level                             |
| The Arabic word check accepts only exact letters, never checks harakat, and answers `uncertain`, never `error`                 | ADR-0010 §4, §8                               | An Arabic reading that is not accepted proves nothing: it can raise a level, never lower it |
| The Arabic word check accepted 30% of correct words on adult clips; children's numbers are unknown                             | ADR-0010 §8                                   | Arabic levels rest on circle questions; reading aloud is a second route                     |
| Whisper invents phrases on clips under about 1 second                                                                          | `benchmark_arabic_whisper.py`                 | No single letters or two-letter syllables are read aloud; letters are tested by listening   |

## 3. The flow

1. **Welcome.** The pet greets the child; the parent's language (Arabic or English) is used.
2. **Arabic, letters (listen and circle).** Easy item; if wrong, a second easy item.
3. **Arabic, words (circle).** Join letters into a word; a second blending item.
4. **Arabic, read a word aloud**, only when exactly one blending item is right. A second word if the
   first is not accepted, and a spare word in place of one that stayed unreadable.
5. **Break.** "Well done! Now to the Quran planet."
6. **Quran, circle.** Easy item (second easy if wrong), then one hard item when an easy one is right.
7. **Quran, read a passage.** The child reads one passage ayah by ayah from the screen.
8. **Result.** The starting level, shown with the planet's level name, never a mark.

A strong child meets 8 or 9 items; a child who cannot read letters stops after 2 circle questions in
Arabic, then meets 2 or 3 circle questions and reads one short ayah in the Quran part.

**Adaptive rules (every step):** a wrong easy item gives a second easy item. Two wrong easy
items end the Arabic part; in the Quran part they leave out the hard circle item only, and the
passage is still read.

**Usable audio (every reading):** the test does not move on until it hears usable audio, and it
never keeps a child.

- **Microphone check.** Before the first reading of each part the child says "Bismillah". The check
  needs real sound, not only the browser's permission, with the AI service's own gate: 0.3 s of
  speech at -50 dBFS or louder and 10 dB above the sound around. It tells "no sound" apart from "too
  much noise". A passed check is kept for that part in that tab only, since the device may change.
  After three failed checks, or with the microphone off, the child may go on without it.
- **Unclear recordings are not readings.** Silence, too little speech, an empty or undecodable file,
  noise around, a recording that is too long, or a time-out with nothing recorded: the API says why
  (`unclear.reason`), the child sees a gentle line, and the same item stays open. Nothing is counted.
- **After three unclear recordings** of one item the child may also go on without the microphone.
  The item closes as not heard, and so does every reading item left.
- **Time limit:** 30 s for a word, 55 s for an ayah, so a full-length recording stays under the AI
  service's 60 s limit. When it runs out, what was recorded is sent: a child may read well and forget
  Stop. A time-out with nothing recorded is unclear; after six on one item it closes as not heard, so
  an older page that loops on it ends.
- **The AI service fails** (down, too slow, an invalid answer): "we can't check right now, it's not
  you", and the child tries once more. AI failures never count towards the three. The second failure
  closes the item, an ayah left out of the count and a word not accepted, and the next item says "we
  couldn't check that one, so let's go on".
- An ayah that was heard but came back `uncertain` is still read once more (§5).

## 4. Arabic part: rules

The Arabic level is the first step the child does not pass, as in the Arabic planet's stages.

| Step        | Passed when                                                            | Not passed: Arabic level                       |
| ----------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| Letters     | an easy item is right (first or second)                                | Beginner (letters stage); the Arabic part ends |
| Words       | both blending items right, **or** one right and the read word accepted | Intermediate (words stage)                     |
| Passed both | —                                                                      | Advanced (sentences stage)                     |

- **When a word is read:** only when exactly one blending item is right, because only then can the
  reading change the level. If the first word is not accepted the child reads a second one; either
  one accepted passes the step. A word that stayed unreadable after two readings is replaced by the
  spare word, once.
- **Reading aloud only raises.** An accepted word is proof; a read that is not accepted counts
  for nothing, because the check cannot tell a misread from a mishearing (§2).
- **No sentence is read.** Missing or passing the sentence step both give advanced (team decision,
  2026-12-20), so reading a sentence cannot change the result and is left out to keep the test
  short.
- **Guessing:** two blending items in a row are right by chance 1 time in 16.

## 5. Quran part: rules

**Circle questions** are saved as the part's score (0 to 100, never shown). They set the Quran level
only when the reading is unknown (below). Two wrong easy items leave out the hard item only.

**The passage.** One passage is drawn at random for each child from the pool (§7). A child whose
Arabic level is beginner reads its first ayah only. Each ayah is sent to the recitation check with
`level: "advanced"`, so every check runs. An ayah that comes back `uncertain` is read once more; if
it is still not clear it is left out of the count. An unclear recording is not a reading (§3).

| What the counted ayat show                                                   | Quran level                                            |
| ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| Word errors in a quarter of the words or more                                | Beginner                                               |
| One or more word errors below a quarter, or a haraka finding at 0.98 or more | Intermediate                                           |
| No word error and no sure haraka (a qalqala finding or none)                 | Advanced                                               |
| Fewer than half of the ayat the child was asked to read                      | Unknown: a provisional level from the circle questions |

A wrong letter inside a word is a word error (whisper-quran reports the word as different), so
"many letter mistakes" lands in beginner or intermediate as the team asked. A word the checker heard
added is not counted: the policy has not approved that finding (`ERR_MEM_INSERTION`, `policy.py`).

**Unknown reading.** A child asked to read one ayah needs that one to count. When too little counts,
the circle questions give a **provisional** level: beginner when no easy item is right, intermediate
when one is, never advanced. It is saved with `provisional: true` on the Quran Assessment. Showing it
to the teacher, on the child's page, is a follow-up.

## 6. One starting level

One starting level: the lower of the Quran and Arabic levels (the existing `childLevel.js` rule). A
combined level above the Arabic level would hold the XP bar until the teacher's Arabic level-up, so it
is not used.

The track levels are saved as today, as 0 (beginner), 2 (intermediate) or 4 (advanced) on
`Child.quranLevel` and `Child.arabicLevel`, so the Quran checker level (`recitationLevelFor`) and the
Arabic stage follow the test. A Quran level the teacher already confirmed is kept: the Quran part is
skipped (the API refuses it) and the starting level comes from that level and the Arabic part.

## 7. The item bank

**Where the items live (2026-12-22).** The bank is in the database, and the content team edits it
in the content admin's "Placement test" section: they write, preview, send to review, publish and
archive every kind of item, in both languages. `placement_items.json` 1.0 is the seed, release 1, and
stays in the repository. Every new or edited item needs a reviewer's approval in the app before it is
published, Arabic and Quran alike, because each item sets every new child's level; nobody approves
an item they wrote. Each publish or archive makes a new release of the bank, but only when the whole
bank still has what the test draws (below) for every age band. A test already open keeps the release
it started with. The routes, the checks and the versions are in
[`docs/contracts/placement-items.md`](../contracts/placement-items.md).

`placement_items.json` 1.0 holds every item, both languages, for all three age bands. Arabic
words and sentences follow the Arabic planet's rules: only the 28 letters, no `ال` in single
words. The ayah and the Quran choices are both in the Uthmani script, the text of
`reference_quran_text.json`, as on the Quran planet. The API checks at start that a right answer that is
a word is one of that ayah's words.

| Part                    | Items                                                                           | Kind                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Arabic letters          | 4, up to two drawn at random                                                    | listen and circle (Ismail's letter recordings), the first or the last letter of a word (AR-L-1, AR-L-4) |
| Arabic words            | 3, two drawn at random                                                          | join the letters and circle the word                                                                    |
| Arabic reading          | 3 words: the first read, the second read, a spare (AR-R-3) for unreadable audio | read aloud, word check                                                                                  |
| Quran circle            | 5: 3 easy (up to two drawn), 2 hard (one drawn)                                 | word in an ayah, count the words, shadda, sukun                                                         |
| Quran passages, phase 1 | Al-Falaq 1–3, Al-Ikhlas 1–4, Al-Kawthar 1–3                                     | read aloud, recitation check                                                                            |
| Quran passages, phase 2 | Al-Buruj 1–3, At-Tariq 1–3, Al-Fajr 1–3, Al-Alaq 1–2                            | needs reference data (§8)                                                                               |

> **Since 2026-12-27** the content admin orders the questions and the passages
> (`docs/contracts/placement-items.md` v1.1): each step asks the first one in that order, so every
> child gets the same items. The draw below is how it was before.

Drawing at random means brothers and sisters rarely meet the same items. Where the letter recordings are
not set up (`LETTER_AUDIO_DIR`), only the items that can be shown are drawn: AR-L-1 and AR-L-4. Circle
questions and passages never share an ayah, and an ayah's text is never copied into the file: the API
takes it from `reference_quran_text.json`. Choices are shuffled for each child. Every item is drawn up
so the answer is not written in the question.

**Approval:** O-04 (the religious reviewer) reviewed and approved every item of
`placement_items.json` 1.0, Quran and Arabic, by voice, after Ismail showed them to him. This was
outside the app, and is recorded as such on release 1 and on each seeded item: `{ by: "O-04
(religious reviewer)", method: "verbal, outside the app", recordedBy: "Ismail", date: "2026-12-22" }`.
It is not an in-app review by any account. O-04 has no account yet; giving him a reviewer account is
a follow-up. Until then, new and edited Quran items are approved in the app by the team's reviewers.

## 8. Phase 2: less-memorised passages

Phase 1 passages are the most memorised surahs, so a child may recite instead of read. Taking the
lower of the two levels (§6) limits the effect: a child who cannot read letters starts at beginner. Phase 2 adds four Juz Amma passages that children
memorise less, each with qalqala on a stop:

1. Add the 11 ayat to `reference_quran_text.json` (Uthmani and imlaei, from the same source).
2. Add the reference recitation files and word timings (`scripts/align_word_timings.py`), and
   check them with `validate_reference_data.py`.
3. Widen `PROTOTYPE_AYAT` for placement use only, so lessons keep their 25 ayat.

This is data work for Ismail and Qussai and needs Mohammad's approval of the wider ayat list.

## 9. Changes by layer

**Items (`packages/contracts/data/placement_items.json`, `placementItems.js`).** New fields:
`kind` (`choice`, `listen_choice`, `read_word`; the API makes a `read_ayah` item of each ayah of a
passage), `step` (`letters`, `words`, `reading`, `quran_circle`), `difficulty` (`easy`, `hard`,
`spare`), `letterAudio` (`{code, kind}` for the letter recordings), `expected` (the word to read), and
`passages` with `surah` and `ayat`. The zod schemas check the seed at start, and each item when the
content team saves it (§7).

**API (`placementController.js`, new `features/placement/services/placementFlow.js`).** The test is server-led, with one
Assessment for each part as before. `POST /placement` with a track starts that part and returns its
first item, or the open one; each answer or reading returns the next item, or what follows the part, so
the browser never sees an answer or a rule, nor a level before the end. The drawn items and the order of
their choices are saved, so a resumed test shows the same ones. The Arabic part comes first, because it
decides how much of the passage is read. New route
`POST /:id/placement/:assessmentId/readings/:code` takes the audio, calls `aiClient` (`checkWord` or
`analyzeRecitation`), saves only the outcome, the counts (`reads`, `unclear`, `timeouts`,
`aiFailures`) and the last reason code, never audio or transcript. The save is guarded on those
counts, so two requests at the same moment count once. The rules of §3 to
§5 are pure functions (`nextItem`, `arabicLevel`, `quranLevel`, `circleScore`) with unit tests for every
row of the tables above. The requests and answers are in `docs/contracts/child-dashboard.md`.

**Starting level (`features/progress/services/childLevel.js`).** No change: the test sets the two track levels and calls
`setStartingLevel`, as before.

**Web (`placement-page.tsx`, `placement-read-aloud.tsx`).** Three new item views: listen and circle
(play button), read a word (the Quran planet's recorder), and the passage read ayah by ayah. Both
languages from the item's `ar` and `en` fields, right to left for Arabic. The AI notice comes before the
child's first recited ayah, as on the Quran planet (`SECURITY-GATES.md`, manual check C). The microphone
check (`placement-mic-check.tsx`, `features/child/utils/mic-level.ts`) comes before each part's first
reading; it keeps only frame levels, and records and sends nothing. The reading view says why a
recording was unclear (§3). A child who goes on without the microphone sends `withoutMicrophone` for
each reading item left: what is left to read counts as not heard.

**AI service.** No change and no new model. The placement uses `/v1/recitation/analyze` and
`/v1/arabic/word` as they are; one test is 1 to 14 short reads per child, usually 3 or 4.

**Pet voice (phase 2).** The pet reads each question's instruction from clips made once with
`make_pet_voice.py` (about 20 files). It never reads Quran text, an item's word or its choices.

## 10. Privacy and safety

- No placement recording is kept: the audio goes to the AI service and is dropped. No transcript
  is returned or stored (NFR-OBS-001, SEC-011).
- The AI service receives an attempt id built from the assessment id, the item code and the item's
  counts, never a child id or name (`aiClient.js`).
- Only the reason a recording was unclear is kept, as a code; the microphone check keeps nothing.
- The child sees no mark and no word like "wrong" or "failed"; messages follow `safe_messages`
  rules 1 and 2.
- A placement never claims mastery (`genai_and_safety_boundaries.md`).

## 11. Measuring it

Before the pilot ends, check the test on the pilot children against the teacher's level after the
first week: the share placed at the teacher's level, placed above, placed below, and provisional.
Target to agree with Mohammad: at least 70% at the teacher's level and under 10% above it.

## 12. Open decisions

| #   | Decision                                                                                                                            | Who              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | Phase 2 passages: wider ayat list and the reference data work                                                                       | Mohammad, Qussai |
| 2   | ~~Every Quran item and passage~~ Done 2026-12-22: O-04 approved every item of 1.0, Quran and Arabic, verbally, outside the app (§7) | O-04             |
| 4   | A reviewer account for O-04, so he approves Quran items in the app (`docs/contracts/placement-items.md`)                            | Follow-up        |
| 3   | Timing: phase 1 before the pilot ends (2026-12-25), phase 2 after                                                                   | Mohammad         |
