# Arabic words stage: feedback messages and behaviour

- **Owner:** Ismail (AI 2: feedback messages, evaluation). Version v0.4, 2026-11-29: handoff for
  Qussai's technical review (§1). v0.3, v0.2 and v0.1 were 2026-11-29.
- **Status:** the decisions in §1.1 are Ismail's. Qussai's technical answers to §1.2 are in §1.5
  (2026-12-01). Nothing here is approved by Mohammad. 🔶 marks what still waits for a review or an
  approval.
- **Scope:** the Arabic words stage. Some of Ismail's decisions also concern the Qur'an path (§1.1,
  items 6 to 9); they are recorded here and are **not** applied to the recitation rules, the CRS,
  the Architecture, the ADRs, the contracts or the code until reviewed and approved (§1.2, §1.3).
- **Based on:** CRS v3.0, AI scope (§2, §3 the Arabic track, FR-ARB-002, FR-QUR-005, FR-QUR-006,
  NFR-AI-002, VAL-014, OPS-008), Architecture v3.0, AI scope (AP-04, §2 the `POST /v1/arabic/word`
  row and the use case "Arabic word check: encouraging feedback only", §4 failure handling), Roadmap
  v3.0, AI scope (§2 week 5, §3 ownership), [ADR-0010](../adr/0010-arabic-words-whisper-large-v3.md).
- **Related:** `packages/contracts/schemas/safe_messages_v1_1.json` (the recitation messages),
  `docs/ai/tajweed_taxonomy_and_feedback.md` (recitation rules and messages),
  `docs/ai/genai_and_safety_boundaries.md` §1.1 (Adeeb), `docs/contracts/ai-result.md`.

> ✅ = decided by Ismail. 🔶 = waiting for Qussai's technical review, Mohammad's approval, or another
> owner (named next to it). A decision by Ismail is not a technical confirmation or an approval by
> Mohammad.

In the words stage a vowelled word is shown and heard, then the child reads it, and local
speech-to-text compares what was said with the expected word (CRS §3, FR-ARB-002). This document
says what the child hears after each reading.

## 1. Handoff summary

### 1.1 Decided by Ismail ✅ (2026-11-29)

1. **Wording:** the messages of §3, in Arabic and English, with a male and a female form in each
   language (the text of a form may be the same as the other's).
2. **Correct-word variations (§4):** one key; the app chooses by the child's language and gender;
   never the same variation twice in a row for the same child; the ending "هيا نكمل!" /
   "Let's continue!" is fixed. "نطقك ممتاز!", "نطقكِ ممتاز!" and "You sound awesome!" are removed;
   the general encouragement stays.
3. **Gender (§5):** the parent or guardian selects the child's gender; it is a required field when
   the child profile is created. The app uses it, never a default; there is no fallback message.
   Musa adds the field in the backend, later.
4. **Gender-neutral rule:** the general rule stays unchanged. The male and female forms are a narrow
   exception for the Arabic words stage only (§6).
5. **Adeeb** remains a helper, never a teacher (§6).
6. **Strict matching (§9):** any difference from the required word is an error: the word, a letter
   or a vowel mark (haraka). No approximate matching accepts a wrong reading, and the system never
   guesses what the child meant to say. This applies to the Qur'an path and to Arabic word practice.
7. **Retries (§7):**
   - Qur'an path: one retry after a wrong reading; if the second reading is also wrong, it is
     referred to the teacher.
   - Arabic self-practice: the child practises alone; after the second attempt the child moves on
     to the next word, with no teacher referral.
8. **Recording length:** at most 30 seconds, on the Qur'an path and in Arabic word practice (§7).
9. **The delayed message (§3.5)** applies to the Qur'an path and to Arabic word practice.

### 1.2 For Qussai's technical review 🔶

Qussai coordinates the API, the result contract, the endpoint integration and the teacher-review
workflow. This does not change the owners in Roadmap §3 (Ahmad: the AI client in the API, the
Arabic module, the session engine).

| #   | Question                                                                                                                                                                              | See  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Q1  | Can strict letter and vowel matching be checked at all? Normalising removes every vowel mark, shadda and sukun today, and ADR-0010 measured 34% exact transcripts on an adult reciter | §9   |
| Q2  | How an uncertain result is handled: what the model cannot decide (nothing usable heard, or vowels it cannot check) must not be called correct, and must not be guessed                | §2.1 |
| Q3  | Telling "a difference was heard" (`error`) apart from "nothing usable heard" (`uncertain`), and aligning ADR-0010 §4 with decision 6                                                  | §2.2 |
| Q4  | The 30-second limit: where it is checked, and what the child hears when a recording is longer (no words-stage message exists)                                                         | §7   |
| Q5  | That the delayed message does not promise a review that never happens, above all in Arabic self-practice, where nothing goes to the teacher                                           | §3.5 |
| Q6  | The teacher-review workflow for the Qur'an path, and which message the child hears there (§3.3 or the recitation messages)                                                            | §3.3 |
| Q7  | Unclear audio: reuse `FEEDBACK_AUDIO_UNCLEAR` without changing its recitation text, or a words-stage key                                                                              | §3.4 |
| Q8  | The message file structure, with Musa for the gender field                                                                                                                            | §8   |
| Q9  | The result of `POST /v1/arabic/word` must let the app tell apart: accepted, error, uncertain, quality rejection, failure                                                              | §2   |

### 1.3 For Mohammad's approval 🔶

These change rules that are written in the CRS, the Architecture or the recitation documents. They
are not applied anywhere until Mohammad approves them.

| #   | Change                                                                                                              | Rule it changes                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Qur'an retries and progression: one retry, then the second wrong reading goes to the teacher and the child moves on | CRS FR-QUR-005 ("cannot move on until it is correct"); the attempt-limit change request in taxonomy §4.1                                            |
| M2  | Qur'an recording length: at most 30 s for the recording                                                             | Today the reading is limited to 30 s and the recording to 60 s (taxonomy §1.2 and open item 5.8; `docs/ai/audio-io-and-eval-dataset.md` A.3)        |
| M3  | Arabic self-practice moves on after the second attempt without a teacher referral                                   | Architecture AP-04 ("Uncertain results go to the teacher"); CRS §2 ("Sends the teacher session notes for anything it cannot judge with confidence") |
| M4  | Strict matching on the Qur'an path: a wrong vowel or letter is an error                                             | CRS §3 level rules and FR-QUR-008: a beginner stops only on a skipped or wrong word; pronunciation is only noted at that level                      |

### 1.4 Owned by others

| Piece                                                                  | State                                  | Who                                    |
| ---------------------------------------------------------------------- | -------------------------------------- | -------------------------------------- |
| Child gender field, required when the parent creates the child profile | Not built; to be added later (§5)      | Musa (backend)                         |
| `POST /v1/arabic/word`, the model, matching                            | Built in week 5 (§1.5)                 | Qussai                                 |
| Result contract, endpoint integration, teacher-review workflow         | Not built                              | Qussai coordinates (Roadmap §3 owners) |
| Showing the messages in the app, choosing a variation                  | Not built (no feedback screen exists)  | App side                               |
| Children's word evaluation (§10)                                       | Design only. No recordings, no results | Ismail, Qussai                         |

### 1.5 Qussai's technical answers (2026-12-01)

Built in week 5: `POST /v1/arabic/word` (`services/ai/app/word_check.py`), the result rules in
`docs/contracts/ai-result.md`, and the messages in
`packages/contracts/schemas/arabic_word_messages_v1.json`.

| #   | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | **Letters: yes, exactly.** No "close" match, no repeated letter written once, and an ال that is read or dropped must match. **Vowel marks, shadda and sukun: no.** Whisper large-v3 writes almost none, so they are removed before comparing and the words stage does not claim to check them. Decision 6 therefore holds for letters only. Over HTTP on the 97 adult reference words: 29 accepted, and none accepted when checked against a wrong word. On the Qur'an path whisper-quran also compares letters only; a haraka finding could come only from quran-muaalem, which feeds the log only since OD-02, so M4 cannot be built yet |
| Q2  | `uncertain` with `quality: ok`: never called correct and never guessed. The child reads again (`FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Q3  | They cannot be told apart yet: the check has the transcript only, with no confidence per word. So anything that is not exactly the word is `uncertain`, and **`error` is not returned for a word** until the children's word evaluation (§10) measures how often a correct reading is heard as something else. `FEEDBACK_ARABIC_WORD_MISMATCH` waits for that. ADR-0010 §4 is updated                                                                                                                                                                                                                                                      |
| Q4  | The same quality gate as recitation, in the AI service: a reading over 30 s (without the silence around it), or a recording over 60 s, is `quality: too_long`, not an attempt. A 30 s limit on the whole recording is M2, for Mohammad. The words-stage text for `too_long` is still open (11.4)                                                                                                                                                                                                                                                                                                                                           |
| Q5  | **There is no later check in self-practice:** the AI service keeps nothing, and nothing goes to the teacher. On the Qur'an path the API's fallback puts the attempt in the teacher's notes, so the promise holds there. In self-practice the delayed message must not promise a review: a text without the promise is a new open item for Ismail (11.8)                                                                                                                                                                                                                                                                                    |
| Q6  | The AI service returns a decision only; it does not count attempts or refer to the teacher. That is the API's session engine (Ahmad, Roadmap §3), not built yet. Which message the child hears there stays open with M1                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Q7  | A words-stage key: `FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR`, with the text of §3.4. `FEEDBACK_AUDIO_UNCLEAR` and its recitation text do not change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q8  | A separate file, `packages/contracts/schemas/arabic_word_messages_v1.json`: each key has `ar` and `en`, each with `male` and `female`, and `used_for`; the correct-word key also has `variations` and the fixed `ending`. `safe_messages_v1_1.json` and its readers do not change. Tests: `services/ai/tests/test_contract.py`                                                                                                                                                                                                                                                                                                             |
| Q9  | The same result format as recitation (NFR-AI-002). `accepted`; `uncertain` with `quality: ok` from a model that ran = not recognised; `quality` not `ok` = rejected, not an attempt; `model: none` = failure or switched off; `error` not returned yet. The table is in `docs/contracts/ai-result.md`                                                                                                                                                                                                                                                                                                                                      |

## 2. The situations

| #   | Situation                            | Key                                   | When                                                                                                       | Decision    | Counts as an attempt? |
| --- | ------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------- | --------------------- |
| 1   | Correct word                         | `FEEDBACK_ARABIC_WORD_CORRECT`        | What was heard is exactly the required word: word, letters and vowel marks (§9)                            | `accepted`  | Yes                   |
| 2   | Wrong word (mismatch)                | `FEEDBACK_ARABIC_WORD_MISMATCH`       | A difference from the required word was heard (§9), first time for this word                               | `error`     | Yes                   |
| 3   | Not recognised (first retry)         | `FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT` | The recording passed the quality check, but the model could not decide, first time for this word 🔶 (Q2)   | `uncertain` | Yes                   |
| 4   | Second attempt, Qur'an path          | `FEEDBACK_ARABIC_WORD_TEACHER_REVIEW` | The second reading of the word is again not correct; it is referred to the teacher 🔶 (M1, Q6)             | 🔶 (Q9)     | Yes                   |
| 5   | Second attempt, Arabic self-practice | 🔶 No message decided yet             | The second reading of the word is again not correct; the child moves on to the next word, no referral (M3) | 🔶 (Q9)     | Yes                   |
| 6   | Silent or noisy audio                | `FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR`  | The quality check rejects the recording (`quality` is not `ok`)                                            | `uncertain` | No (VAL-014)          |
| 7   | AI delay or interruption             | `FEEDBACK_ARABIC_WORD_DELAYED`        | The AI service is down, slow (20 s, NFR-PERF), gives an invalid result, or the model is switched off       | `uncertain` | Yes, saved            |

`FEEDBACK_AUDIO_UNCLEAR` already exists for recitation; whether the words stage reuses it or gets a
key of its own is open (Q7). The other five keys are new. All six fit the pattern the contract
checks on every `messageKey`, `^FEEDBACK_[A-Z_]+$`.

### 2.1 Correct, wrong, not recognised and unclear audio are different things

- **Unclear audio (6)** is about the recording, measured before any model listens: silence, noise,
  clipping. The child is not judged at all, and the reading does not count (VAL-014 for recitation;
  the same for words 🔶 Q4, Q7).
- **Wrong word (2)** means a difference from the required word was heard (decision 6, §9). It is an
  error, and the child hears the mismatch message and tries again.
- **Not recognised (3)** means the model could not decide: nothing usable was heard, or a part it
  cannot check. That is the model's doubt, not the child's mistake: it is never called correct and
  the system never guesses (decision 6). How it is handled is Qussai's to confirm (Q2). On the adult
  reference clips about 40% of words came back "not close" (ADR-0010 §4), so this case may be
  common.

### 2.2 Wrong word and ADR-0010

Architecture v3.0 §2 lists `accepted`, `error` and `uncertain` as the outcomes of
`POST /v1/arabic/word`. ADR-0010 §4 (2026-11-23) says "nothing close heard" is `uncertain`, never
`error`. Ismail's decision 6 makes a heard difference an error; it does not make "nothing usable
heard" an error. Today the words check compares text only and has no confidence measure for words
(ADR-0010 §1, §4), so it cannot yet tell the two apart. 🔶 Qussai: Q3.

## 3. Wording ✅

Exact text as decided by Ismail. Each language has a male and a female form; the app chooses it from
the gender the parent or guardian selected (§5). No message blames the child.

### 3.1 `FEEDBACK_ARABIC_WORD_CORRECT`

| Form   | Arabic                    | English                           |
| ------ | ------------------------- | --------------------------------- |
| Male   | أحسنت يا بطل! هيا نكمل!   | Well done, champ! Let's continue! |
| Female | أحسنتِ يا نجمة! هيا نكمل! | Well done, star! Let's continue!  |

The variations of §4 are used with this key.

### 3.2 `FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT` (not recognised, first retry)

| Form   | Arabic                               | English                                        |
| ------ | ------------------------------------ | ---------------------------------------------- |
| Male   | لم أسمعك بوضوح، هيا نجرّب مرة أخرى.  | I didn't hear you clearly—let's try once more. |
| Female | لم أسمعكِ بوضوح، هيا نجرّب مرة أخرى. | I didn't hear you clearly—let's try once more. |

### 3.3 `FEEDBACK_ARABIC_WORD_TEACHER_REVIEW` (second attempt, Qur'an path)

One text for every child: it names neither the teacher's gender nor the child's (no معلمك or
معلمتك).

| Form            | Arabic                                  | English                                                          |
| --------------- | --------------------------------------- | ---------------------------------------------------------------- |
| Male and female | سيستمع المعلم إلى المحاولة، ونكمل الآن! | The teacher will listen to this attempt, and we'll continue now! |

- Used only where a reading is referred to the teacher. In Arabic self-practice nothing is referred
  (decision 7), so this message is not used there.
- 🔶 Qussai (Q6): on the Qur'an path, whether the child hears this text or the recitation messages
  (`FEEDBACK_TEACHER_REVIEW`, `FEEDBACK_RETRY_LIMIT_MOVE_ON`) depends on the teacher-review
  workflow, and on Mohammad's approval (M1).

### 3.4 Unclear audio: silent or noisy (words stage)

| Form   | Arabic                              | English                                   |
| ------ | ----------------------------------- | ----------------------------------------- |
| Male   | حاول مجددًا يا بطل، لنسمعك بوضوح!   | Try again, champ. Let's hear you clearly! |
| Female | حاولي مجددًا يا بطلة، لنسمعك بوضوح! | Try again, champ. Let's hear you clearly! |

- The English text is the same in both forms; the Arabic follows the child's gender.
- The key is `FEEDBACK_ARABIC_WORD_AUDIO_UNCLEAR` (Q7, §1.5). `FEEDBACK_AUDIO_UNCLEAR` keeps its
  recitation text in `safe_messages_v1_1.json` (لم يصلنا صوت واضح…).

### 3.5 `FEEDBACK_ARABIC_WORD_DELAYED` (AI delay or interruption)

| Form   | Arabic                                   | English                                                    |
| ------ | ---------------------------------------- | ---------------------------------------------------------- |
| Male   | لا بأس، نكمل الآن ونراجع قراءتك لاحقاً.  | That's okay—let's keep going and check your reading later. |
| Female | لا بأس، نكمل الآن ونراجع قراءتكِ لاحقاً. | That's okay—let's keep going and check your reading later. |

- Decided for the Qur'an path and for Arabic word practice (decision 9).
- 🔶 Qussai (Q5): the message says the reading will be checked later. In Arabic self-practice nothing
  goes to the teacher (decision 7), so it must be confirmed that a later check really happens there;
  otherwise the message promises a review that never comes. The wording is not changed here.

### 3.6 `FEEDBACK_ARABIC_WORD_MISMATCH` (wrong word)

| Form            | Arabic                         | English                              |
| --------------- | ------------------------------ | ------------------------------------ |
| Male and female | نسمعها معاً ثم نحاول مرة أخرى. | Let's listen together and try again. |

Said after a wrong reading (§2, situation 2). It can be produced only once Q3 is settled.

### 3.7 Not decided yet 🔶

- The message a child hears when moving on after the second attempt in Arabic self-practice (§2,
  situation 5).
- The message for a recording longer than 30 s in the words stage (Q4). `FEEDBACK_AUDIO_TOO_LONG`
  is a recitation message ("read just this verse").

## 4. Correct-word variations ✅

### 4.1 The lists

| Male Arabic    | Female Arabic   | English           |
| -------------- | --------------- | ----------------- |
| أحسنت يا بطل!  | أحسنتِ يا نجمة! | Well done, champ! |
| رائع يا نجم!   | رائعة يا مبدعة! | Great job, star!  |
| جميل جداً!     | جميل جداً!      | Nice reading!     |
| مبدع!          | مبدعة!          | Way to go!        |
| بارك الله فيك! | بارك الله فيكِ! |                   |

- **Removed by Ismail (2026-11-29):** "نطقك ممتاز!", "نطقكِ ممتاز!" and "You sound awesome!". They
  praised pronunciation the check cannot confirm (§6, rule 2). The general encouragement stays.
- The rows are not translations of each other: Arabic has five variations per form, English has
  four, and the English text is the same in both forms. Each language list is used on its own. No
  other variation is added or changed here.

### 4.2 The variation rule ✅

1. **One key.** Every variation is `FEEDBACK_ARABIC_WORD_CORRECT`. The AI service never knows which
   variation was played; the attempt stores the key only, as for every other message.
2. **The app chooses** a variation that matches the child's language and gender (§5).
3. **No repeat in a row:** the same variation is never played twice in a row for the same child.
4. **The ending is fixed in both languages.** A variation changes only the opening encouragement.
   The ending is always said after it, exactly, and is never chosen at random or left out:
   - Arabic: "هيا نكمل!". For example, the variation رائع يا نجم! is said as رائع يا نجم! هيا نكمل!
   - English: "Let's continue!". For example, the variation Great job, star! is said as Great job,
     star! Let's continue!

How the app implements the rule (storing the last variation per child, the recordings) is out of
scope here. Each variation is its own pre-recorded clip (CRS §2: the agent uses pre-recorded voice
lines).

## 5. Choosing male or female wording

### 5.1 What exists today

- The child profile has **no gender field yet.** `apps/api/src/features/children/models/Child.js` stores name, date of
  birth, family, country, home language, interests, learning goals, Arabic and Quran levels,
  schedule and status. Nothing in `apps/api/src/features/*/validation/`, `apps/web/src/` or
  `packages/contracts/src/` holds a gender either.
- Teachers have no gender field either (`apps/api/src/features/accounts/models/User.js`,
  `apps/api/src/features/teaching/models/TeacherAssignment.js`). The teacher-review message does not need one: it is
  the same for every child (§3.3).

### 5.2 The decision ✅

- **Both forms are kept**, in Arabic and in English, in this document and in the recordings.
- **The parent or guardian selects the child's gender.** It is a required field when the child
  profile is created. The words-stage messages use the selected gender. The app never assumes the
  male form, or any form, by default, and a child profile has no gender-unknown case, so there is
  no fallback message.
- **Musa will add the child gender field later**, as part of the backend work. Until it exists, the
  app cannot choose between the forms. This document does not add the field or change any data
  model or contract.
- The field is new personal data about a child, so the consent text and who may see it go with that
  work.

### 5.3 Where the choice is made

- **In the app, never in the AI.** The AI service returns a `messageKey` only. The app picks the
  text and the voice clip from the key, the child's gender and the interface language. The AI
  service never receives the child's gender, and the AI client sends no child data at all
  (`apps/api/src/shared/clients/aiClient.js`, top comment). This keeps the rule that model text is never shown
  to a child (`docs/contracts/ai-result.md`, "Rules").
- The same holds for the variations of §4: the app chooses, the key does not change.

## 6. The writing rules and the words stage

The global writing rules stay as they are. **Every exception here is for the Arabic words stage
only.** It does not change the general rules, the recitation messages or their rules, and it is not
a project-wide rule change.

| #   | Rule (source)                                                                                                                                                                                         | Words stage                                                                                                           | State                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Gender-neutral address, "we" forms (`safe_messages_v1_1.json` `_meta` rule 1; taxonomy §3 rule 1; `docs/ai/genai_and_safety_boundaries.md` §1.1: "Lines that speak to the child stay gender-neutral") | Male and female forms (أحسنتِ, حاولي, يا بطلة)                                                                        | ✅ Narrow exception for the words stage; rule unchanged   |
| 2   | No claim of mastery or closeness (`_meta` rule 2; taxonomy §3 rule 2; AP-04)                                                                                                                          | "نطقك ممتاز!" / "You sound awesome!" removed from the variations (§4.1)                                               | ✅ Resolved; rule unchanged                               |
| 3   | The agent is not named; a message that needs a person names the teacher (`_meta` rule 6; taxonomy §3 rule 6). The "we" forms belong to rule 1                                                         | لم أسمعك / I didn't hear you names no one; Arabic first-person verbs show no gender. No rule forbids the first person | ✅ No conflict; rule unchanged                            |
| 4   | Adeeb is a helper, never a teacher; no line says Adeeb checks or corrects like a teacher (genai doc §1.1)                                                                                             | Adeeb stays a helper. The delayed message says the reading will be checked later (§3.5)                               | ✅ Rule kept. 🔶 Qussai: Q5                               |
| 5   | `FEEDBACK_AUDIO_UNCLEAR` has one text, used for recitation                                                                                                                                            | A words-stage text (§3.4)                                                                                             | Words-stage text ✅; recitation text unchanged; key 🔶 Q7 |

The existing recitation keys have their own spoken-gender question, unchanged by this document:
`FEEDBACK_TEACHER_REVIEW` says معلمك … تلاوتك and `FEEDBACK_RETRY_LIMIT_MOVE_ON` says معلمك.
Written without vowel marks they look neutral, but a recorded voice has to say them as male (-ka)
or female (-ki) (taxonomy §5.9).

## 7. Behaviour

The retry and progression decisions are Ismail's (§1.1, item 7). On the Qur'an path they change the
CRS (M1); in Arabic self-practice they need an exception to AP-04 and CRS §2 (M3). None of this is
in the code.

```text
The child reads the word (a recording of at most 30 s, Q4)
 ├─ quality check rejects the recording ──► the unclear-audio message (§3.4); record again;
 │                                            not an attempt
 ├─ AI down, slow, invalid, or switched off ► uncertain + FEEDBACK_ARABIC_WORD_DELAYED; move on (Q5)
 ├─ exactly the required word ────────────► accepted + FEEDBACK_ARABIC_WORD_CORRECT (a variation,
 │                                            then the fixed ending, §4.2)
 ├─ a difference heard, 1st time ─────────► error + FEEDBACK_ARABIC_WORD_MISMATCH; try again (Q3)
 ├─ model cannot decide, 1st time ────────► uncertain + FEEDBACK_ARABIC_WORD_TRY_AGAIN_SOFT;
 │                                            try again (Q2)
 └─ 2nd attempt, again not correct
      ├─ Qur'an path ─────────────────────► referred to the teacher; the child moves on
      │                                      (FEEDBACK_ARABIC_WORD_TEACHER_REVIEW 🔶 Q6; M1)
      └─ Arabic self-practice ────────────► the child moves on to the next word; no referral
                                             (message not decided, §3.7; M3)
```

- **The child is never blamed for the model's doubt** and never stuck.
- **Who counts:** the API's session engine counts the readings of each word, not the AI result
  (taxonomy §4.1). The teacher-review workflow is Qussai's to coordinate (§1.2).
- **A rejected recording does not count** towards the two attempts (as VAL-014 does for
  recitation) 🔶 Q4.
- **Kill switch:** when the words model is off, the stage continues as listen and record
  (Architecture §4). Architecture §4 also sends every item to the teacher's notes; for Arabic
  self-practice that is part of M3.
- **30 seconds** is the maximum recording length, on both paths. Where it is checked and what the
  child hears when it is exceeded: Q4. For the Qur'an path it changes today's limits: M2.

## 8. Where the messages will live

### 8.1 Why they are not in `safe_messages_v1_1.json` yet

- `services/ai/tests/test_contract.py` (`test_every_message_has_arabic_english_and_its_use`) requires
  `ar`, `en` and `used_for` to be plain, non-empty strings, so `ar` cannot become an object or a list.
- With plain strings, only one form fits in `ar`. A screen that reads `ar` would then give one
  gender's form to every child, which breaks the rule that the app never assumes a gender (§5.2).
- Adding fields beside `ar` and `en` passes the tests, but it changes the format the app reads. The
  app reads the messages, and the result contract is Qussai's to coordinate, with the Roadmap §3
  owners and Musa for the gender field it depends on.

### 8.2 Proposed structure 🔶 (Q8)

`ar`, `en` and `used_for` stay plain strings, so every current test and reader keeps working.
Optional fields carry the two forms and the variations, and the app reads the form of the child's
selected gender (§5.2). There is no gender-unknown case, so `ar` and `en` do not hold a fallback
message:

```json
{
  "FEEDBACK_ARABIC_WORD_CORRECT": {
    "ar": "(plain string for the current tests; content to be agreed, item 2)",
    "en": "(plain string for the current tests; content to be agreed, item 2)",
    "used_for": "words stage: decision=accepted",
    "forms": {
      "male": { "ar": "…", "en": "…" },
      "female": { "ar": "…", "en": "…" }
    },
    "variants": { "ar_male": ["…"], "ar_female": ["…"], "en": ["…"] }
  }
}
```

To agree before it goes into the file:

1. The structure itself (Qussai coordinates; the app reads it; Musa for the gender field).
2. What the plain `ar` and `en` strings hold: never a message a child hears, and never one gender's
   form as a default (§5.2).
3. The unclear-audio key (Q7).
4. The version: raise `_meta.version` and keep the file name `safe_messages_v1_1.json`, which is
   written in seven places in the code and the docs.
5. One test that the new fields, when present, hold non-empty strings.

Nothing is renamed or removed: saved attempts keep their keys.

## 9. Strict matching

### 9.1 The decision ✅

Any difference from the required word is an error: the word, a letter, or a vowel mark (haraka). No
approximate matching accepts a wrong reading, and the system never guesses what the child meant.
This replaces the "close" proposal (at most one letter of difference) of ADR-0010 §4 as the
educational rule; ADR-0010 itself is Qussai's to update (Q3). It applies to the Qur'an path and to
Arabic word practice; on the Qur'an path it changes the level rules (M4).

### 9.2 What the code does today 🔶 (Q1)

- Normalising **removes every vowel mark, shadda and sukun** and the Quranic marks
  (`MARKS` in `services/ai/app/adapters/whisper_quran.py`), and treats ٱ أ إ آ as ا, ى as ي, ؤ as و,
  ئ as ي and ة as ه (`SAME_LETTER`).
- The benchmark also writes a repeated letter once and allows one letter of difference
  (`services/ai/scripts/benchmark_arabic_whisper.py`, `words_of` and `matches`).
- ADR-0010 measured 34% exact transcripts on the adult reference clips.

So, as the code is today, these cases would not be errors, although decision 6 makes them errors:

| Case                                | Example              | The code today           |
| ----------------------------------- | -------------------- | ------------------------ |
| Wrong vowel (haraka)                | كَتَبَ read as كُتُب | Not seen (marks removed) |
| Missing shadda                      | Shadda dropped       | Not seen (marks removed) |
| One letter changed, meaning changes | قلب read as كلب      | Accepted (one letter)    |
| One letter changed, close sound     | س for ص              | Accepted (one letter)    |
| Hamza or ta marbuta written forms   | أ / ا, ة / ه         | Merged before comparing  |
| Dropped ال that should be heard     | الكتاب read as كتاب  | Not accepted             |

Whether a strict check of letters and vowel marks is possible, and what happens to the parts that
cannot be checked (never called correct, never guessed: Q2), is for Qussai to verify. Nothing here
says it is possible.

## 10. Children's word evaluation (ADR-0010 Q1 and Q2): design

Design only: no child has been recorded and there are no results.

- **Before any recording:** a separate parental consent for model use (SEC-017), the restricted
  folder on the GPU machine, anonymous ids only, as for recitation
  (`docs/ai/audio-io-and-eval-dataset.md` B.3).
- **Words:** the words of the words stage, each recorded by a few children of each age band (6-8,
  9-11, 12-14).
- **Labels, per recording, by a teacher:** `correct`, `mismatch` (with what was read when it is a
  real word), or `poor_audio`; for a mismatch, the kind of mistake from the table in §9.2 (vowel,
  shadda, letter, ال, other). A second teacher on part of the set, so agreement can be measured,
  which week 4 could not do.
- **Numbers:** false accept (a mistake told "correct"), the share of correct readings that come back
  `uncertain` (how often a child is asked to read again), the gate's rejections, each by age band and
  by kind of mistake.
- **Method:** split by child; choose the settings on dev only, check them once on test, and keep
  every gate or rule change on dev, so the test children are not seen before the final run.
- **Targets:** not set. Mohammad sets them, as for recitation (B.8).

## 11. Open items

| #     | Item                                                                                          | Who                        |
| ----- | --------------------------------------------------------------------------------------------- | -------------------------- |
| 11.1  | Questions Q1 to Q9 (§1.2)                                                                     | Qussai                     |
| 11.2  | Approvals M1 to M4 (§1.3)                                                                     | Mohammad                   |
| 11.3  | The message when a self-practice child moves on after the second attempt (§3.7)               | Ismail                     |
| 11.4  | The words-stage message for a recording longer than 30 s (§3.7), after Q4                     | Ismail                     |
| 11.5  | The child gender field, required when the parent or guardian creates the child profile (§5.2) | Musa (backend), later      |
| 11.6  | Consent and recordings for the children's word set (§10)                                      | Mohammad, then Ismail      |
| 11.7  | Review of every message inside the app (Roadmap week 5, Ismail), once the app shows them      | Ismail, after the app side |
| 11.8  | A delayed-message text for Arabic self-practice that does not promise a later check (Q5)      | Ismail                     |
| 11.9  | §3.1 says "Well done, star!" for a girl, but §4.1 gives one English list for both forms       | Ismail                     |
| 11.10 | §4.1: "بارك الله فيك!" has no English line; the English list has four variations              | Ismail                     |
