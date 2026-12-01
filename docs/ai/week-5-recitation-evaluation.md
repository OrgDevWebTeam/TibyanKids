# AI week 5: recitation evaluation, confidence, feedback and teacher escalation

- **Owner:** Ismail (AI 2: evaluation, tajweed, the evaluation set, learner feedback). Version v0.4,
  2026-12-01.
- **Version history:**
  - v0.4, 2026-12-01: correction pass after two audits. Mock mode still runs `decide()` (§2);
    Mousa owns the backend (header, §4.3, §9); QS8 goes to Mousa; the inspected code is named by
    branch and commit; R6 is not implemented (§7.1); the screen or app owner needs team
    confirmation (§7.2); the review notes are `docs/ai/week-4-evaluation-review.md` (§5); the
    reference recitation source and its pending licence (§3.1).
  - v0.3, 2026-12-01: documentation update from a repository audit. Added: the service's mock-mode
    default and its two early 400 checks (§2); how vowel marks are handled (§2, §3.4); a comparison
    of the reference transcripts with the reference text, vowel marks kept (§3.3); the unit tests
    behind §4 and what they do not show (§4.2); three gaps between taxonomy §1.4 and the code (§6.4);
    no field for the teacher's labels (§7.1); which branch holds the Arabic words stage document
    (§7.1, §10). Clarified in the final review: `accepted` is a policy outcome, not proof of an
    error-free recitation, and the §4.1 row is named "Accepted (policy pass)" (§2, §4.1, §8); the
    normalized comparison misses vowel-mark-only differences (§2, §3.2); the unit tests that were
    run and those that were not (§4.2); which threshold `decide()` uses, with 0.95 as the default
    (§4.1, §6.2, §7.1); R1 can be inferred under the current pipeline, but the findings below the
    threshold can be named only if the threshold used at the time is known (C5, §4.3, §7.2, §8); the
    teacher's `correct` label is not the `accepted` decision (§7.2); Qur'an retries go to the
    teacher, Arabic self-practice retries do not (§7.1, §10). No decision, conclusion or limit of v0.2 is removed.
  - v0.2, 2026-12-01: corrections after a review against `main` and the cited reports.
  - v0.1, 2026-11-29: first version.
- **Week 5 tasks covered:** lead the recitation pipeline from the evaluation side, the ASR and
  alignment trial, confidence handling, the evaluation set, mapping provider outputs to
  learner-friendly tajweed feedback, and teacher escalation.
- **Status:** analysis and proposals. Every figure below is quoted from a document or a file named
  next to it, or was measured for this document on public reference data and the transcripts of the
  adult reference recitation kept in the repository (§3.3). No model was run, and no child's
  recording was opened for this document. 🔶 = proposal, waiting for the review or
  approval named next to it. Nothing here changes the code, the contract, the CRS, the Architecture
  or an ADR. "In the inspected code" means implemented in the code on
  `test/week5-policy-and-mapping` at `e7ed797`; "designed" means written in a document but not
  implemented.
- **Ownership (Roadmap v3.0, AI scope, §3):** Qussai owns the AI service, the models, the quality
  gate, the adapters and the decision policy; Ismail owns the timings, the evaluation and the
  threshold. Mousa owns the backend: the AI client in the API, Quran attempts, upload, files, the
  session engine and the teacher-review workflow. Roadmap v3.0 §3 historically gave Ahmad, who has
  left the team, the AI client in the API, Quran attempts, upload and files, the agent session
  engine, the Arabic module (word check), and the AI result contract with Qussai; it did not name a
  teacher-review workflow. This document stays on Ismail's side and lists what needs Qussai (§9) and
  Mohammad (§10). Note: the header comments of `apps/api/src/Models/QuranAttempt.js` and
  `apps/api/src/controllers/recitationController.js` name Qussai as owner, while Quran attempts are
  now Mousa's. This document follows the current ownership.
- **Related:** `services/ai/README.md` (the pipeline), `docs/ai/audio-io-and-eval-dataset.md` (audio
  and the evaluation set), `docs/ai/week-4-evaluation.md` and ADR-0011 (OD-02),
  `docs/ai/tajweed_taxonomy_and_feedback.md` (codes, messages, escalation), ADR-0010 (the Arabic
  words stage, a separate track).

## 1. What already exists and what this adds

| Task                     | Already in the repository                                                                                      | Added here                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Recitation pipeline      | The stages and the code (`services/ai/README.md`, "How it works"); audio rules (dataset doc, Part A)           | Each stage read as an evaluation outcome, with what can go wrong (§2)                |
| ASR and alignment trial  | Week 1-2 measurements (archive); week 4 evaluation; reference word timings and their validator; ADR-0010       | What the trials show, their limits, a validator run, the next trial (§3)             |
| Confidence handling      | `decide()` in `services/ai/app/policy.py`; taxonomy §4 rule 1                                                  | The four outcomes as the code makes them today, and the gaps found (§4)              |
| Evaluation set           | Dataset doc Part B; week 4 evaluation §1 and §7                                                                | The gaps that limit this week's questions (§5)                                       |
| Tajweed feedback mapping | muaalem output to codes (taxonomy §1.4, `error_code()`); codes to messages (taxonomy §3, `CODES` in policy.py) | What reaches the result today, the evidence per code, a rule for showing a code (§6) |
| Teacher escalation       | Taxonomy §4 and §4.1; the teacher's labels (taxonomy §4.2)                                                     | The reasons, what the teacher could see for each, the gaps (§7)                      |

The Roadmap extract (v3.0, AI scope, §2) lists for Ismail in week 5 "Review feedback messages inside
the app". The tasks above are the week 5 assignment as given to Ismail; this document covers both,
and the in-app review still waits for a screen that shows the messages.

## 2. The recitation pipeline, read as evaluation outcomes

Stages as in `services/ai/README.md`; files on `test/week5-policy-and-mapping` at `e7ed797`.

Before stage 1, in `services/ai/app/main.py`:

- **`MOCK_MODE` defaults to `"true"`** (`is_mock_mode()`, `main.py:24`): unless the setting is
  `false`, the service loads no model and returns a mock result (`mock_recitation`). Stages 1 to 3
  below (decoding, the quality gate, model inference) do not run on the audio, but `mock.py` still
  calls `decide()` (stage 4) on mock findings.
- **Two checks answer HTTP 400 before any decoding or quality check,** in mock mode as well:
  `AYAH_NOT_SUPPORTED` when the ayah is not one of the prototype ayat (`main.py:79`), and
  `FILE_TOO_LARGE` when the upload is over 5 MB (`MAX_AUDIO_BYTES`, `main.py:83`). Neither is an
  outcome of §4.

| Stage             | Code                                  | What it decides                                                                    | Outcome class (§4)                         | What can go wrong (evidence)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Decode         | `app/audio.py` `decode_audio()`       | Can the upload be read at all                                                      | Invalid (`AudioError` → record again)      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2. Quality gate   | `app/audio.py` `check_quality()`      | `silent`, `too_short`, `too_noisy`, `too_long` or `ok`                             | Invalid (not an attempt, VAL-014)          | The gate passed all 6 recordings the teacher marked `poor_audio` (week 4 §4)                                                                                                                                                                                                                                                                                                                                                                     |
| 3a. whisper-quran | `app/adapters/whisper_quran.py`       | Skipped, different and extra words (`ERR_MEM_*` only)                              | Feeds 4                                    | Its output carries vowel marks, but `compare_words()` passes both sides through `normalize()`, which strips them (`MARKS`) before comparing, so the normalized word comparison cannot detect vowel-mark differences (§3.4). Recordings with a pronunciation error that were accepted: 0.25 on dev (7 of 28) and 0.30 on test (3 of 10) (week 4 §3). The overall intermediate false accept is 0.20 (week 4 §3); "0.20-0.30" is ADR-0011's summary |
| 3b. quran-muaalem | `app/adapters/muaalem.py`             | Letters, vowels and tajweed (`ERR_PRON_*`, `ERR_TAJ_*`)                            | Logged only since ADR-0011                 | Madd: 7 findings on dev, none right; ghunna never produced (week 4 §5)                                                                                                                                                                                                                                                                                                                                                                           |
| 4. Decision       | `app/policy.py` `decide()`            | `accepted`, `error` or `uncertain`, from whisper-quran's findings alone (ADR-0011) | Accepted (policy pass), error or uncertain | §4.2, gaps C1 and C2                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5. API            | `apps/api/src/ai/aiClient.js`         | The result, or a fallback `uncertain` when the AI fails (§7.1, R4)                 | Uncertain (fallback)                       | —                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 6. Saved attempt  | `apps/api/src/Models/QuranAttempt.js` | Stores model, version, decision, quality, findings, and `aiFailure`                | —                                          | The threshold and the policy version are not stored (gap C5)                                                                                                                                                                                                                                                                                                                                                                                     |

## 3. ASR and alignment trial

### 3.1 What has been measured

| Trial                                   | Data                                                                                                                                                                 | Result                                                                                                                                                                                                                                                                                                                                                                        | Source                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Both models on the reference recitation | 25 ayat, one adult professional reciter                                                                                                                              | whisper-quran 25 `accepted`; quran-muaalem 23 `accepted`, 2 `uncertain` (108:1, 113:3), 0 `error`. Measured at the `beginner` level on the week-2 code, before OD-02. The threshold is not stated in the archive; the default before OD-02 was 0.70 (`policy.py` at `5f1349e`), but the exact value used is unverified (the measured commits are not in the local repository) | `docs/ai/archive/week-1-2-measurements.md`   |
| Both models on children                 | 17 children, 425 recordings, one teacher                                                                                                                             | whisper-quran at 0.95, dev: false reject 0.059 / 0.045 (beginner / intermediate), false accept on memorization 0 of 11, uncertain 0.42; word located 1.0 / 0.83                                                                                                                                                                                                               | `docs/ai/week-4-evaluation.md` §3            |
|                                         |                                                                                                                                                                      | Test (run once): false reject 0.0075 / 0.0039, uncertain 0.28; test had few stopping errors (5 and 15 of 272)                                                                                                                                                                                                                                                                 | Same                                         |
|                                         |                                                                                                                                                                      | By age, uncertain: 0.92 for the one dev child aged 6-8, 0.53 for that band on test                                                                                                                                                                                                                                                                                            | Same                                         |
| Error codes word by word                | Dev, 146 recordings                                                                                                                                                  | Madd: teacher 1 word, muaalem 7 findings, 0 right. Ghunna: teacher 21 words, 0 findings. Madd asli: teacher 4, 0 findings. Insertion: whisper 1, 0 right                                                                                                                                                                                                                      | `docs/ai/week-4-evaluation.md` §5            |
| Reference word timings (alignment)      | The 25 reference ayat, recited by Al-Husary (VerseByVerseQuran / EveryAyah): the project's approved intended source; written licence confirmation still pending (L0) | Proposed by CTC forced alignment, reviewed by ear, then set by hand                                                                                                                                                                                                                                                                                                           | Model register §4; dataset doc, status table |
| Arabic words ASR (separate track)       | 97 reference words, adult                                                                                                                                            | See ADR-0010; not part of the recitation pipeline                                                                                                                                                                                                                                                                                                                             | ADR-0010                                     |

### 3.2 What the trials show

- **whisper-quran let through 0 of 16 memorization errors: not seen to fail.** No memorization error
  was let through on dev or test, but 16 recordings are too few to say it meets the target (week 4
  §3).
- **whisper-quran alone does not check pronunciation or tajweed.** It writes words and compares them
  after `normalize()` has stripped the vowel marks (§2, §3.4). So a difference in vowel marks alone
  is not detected, and a letter difference is detected only when it changes the normalized word.
- **muaalem's tajweed findings are not shown to work yet** for madd and ghunna (week 4 §5). No
  word-by-word result is reported for qalqala, letter substitution or vowel errors.
- **The child's audio is never aligned.** The word segment in a finding is the reference reciter's
  timing, used for replay. Where the child made a mistake comes from whisper-quran's word comparison,
  and its word location was 1.0 and 0.83 on dev (week 4 §3).

### 3.3 Check run for this document

On 2026-11-29, in `packages/contracts/data`,
`python validate_reference_data.py reference_quran_text.json reference_word_timings.json` (strict
mode, as in CI) printed: "text: 25 ayat, 97 words", "timings: 25/25 ayat covered", "RESULT: ALL
CHECKS PASSED". From the same reference timings: an ayah lasts 4.5 to 14.9 s (median 6.3 s), a word
0.36 to 7.09 s (median 1.44 s). These are the adult reciter's timings, not children's.

**Reference transcripts against the reference text, vowel marks kept (2026-12-01).** This bears on
whether whisper-quran writes the same spelling as the reference words it is compared with. It is
partial evidence, from one adult reciter only, and says nothing about how whisper-quran does on
children's recordings.

- **Data:** the 25 transcripts in `services/ai/tests/data/whisper_reference_transcripts.json`
  (whisper-quran's output on the 25 reference recordings, per the message of commit `7433602`; not
  re-run here), against `text_imlaei` and `text` (Uthmani) of each word in
  `packages/contracts/data/reference_quran_text.json`.
- **Method:** a read-only script outside the repository. Each transcript was split on whitespace and
  compared word by word, character for character. Nothing else was applied: no `normalize()`, no
  removal of vowel marks, no letter folding. (Unicode NFC was also tried; it changed no result.)
- **Result:** all 25 transcripts contain vowel marks, and every one has the same number of words as
  its ayah (97 words in all).
  - **Against `text_imlaei`:** 16 of 25 transcripts match exactly, 9 do not; 87 of 97 words match,
    10 do not.
  - **Against `text` (Uthmani):** 2 of 25 transcripts and 50 of 97 words match exactly, so the
    transcripts are much closer to the Imla'i spelling than to the Uthmani one, though they match
    neither exactly.
- **The 10 differing words (against `text_imlaei`)** are all diacritic differences, in 3 kinds:
  - **Sukun added on a noon:** 6 words. Whisper writes مِنْ and the reference مِن (113:2, 114:4); the
    same for وَمِنْ (113:3, 113:4, 113:5) and يَكُنْ (112:4).
  - **No dagger alif (U+0670):** 3 words. الرَّحْمَنِ against الرَّحْمَٰنِ (1:1, 1:3), and إِلَهِ against
    إِلَٰهِ (114:3).
  - **No shadda:** 1 word, لَهُ against لَّهُ (112:4).
- **What this shows:** with vowel marks kept, the transcripts are not equal to the reference text,
  Imla'i or Uthmani. All 10 differences are marks that `normalize()` strips (shadda, sukun, dagger
  alif), which is consistent with `test_every_reference_recitation_is_read_without_errors` in
  `services/ai/tests/test_whisper_words.py` expecting no findings for any of the 25 (that test was
  not run for this document: `torch` is not installed on this machine). It also means a comparison
  that kept vowel marks would need these spelling conventions settled first.

### 3.4 Limits

1. Vowel marks are removed before the word comparison. whisper-quran's output carries vowel marks
   (all 25 reference transcripts, §3.3), and `compare_words()` passes both the reference words and
   the said words through `normalize()`, which strips the marks (`MARKS`) and folds a few letter
   forms (`SAME_LETTER`) in `whisper_quran.py`.
2. Whisper reads a 30 s window; a longer reading is cut (dataset doc A.3, "Why 30 s of reading").
3. A looping whisper output is stopped and the ayah becomes `uncertain` (`Runaway`).
4. The child's audio is not aligned (§3.2).
5. The children's set has one teacher and 17 children (§5).

### 3.5 Next trial 🔶 (GPU machine; Qussai runs the models, Ismail the analysis)

1. **Per-code results for muaalem on dev,** from the saved outputs of week 4: `run_models.py` saves
   each model's findings (code and word) per recording, so this needs counting, not a new model run.
   The counting function does not exist yet (`services/ai/app/evaluation.py` has none).
2. **The confidence of words whisper-quran heard as correct** (gap C1). The saved outputs keep
   findings only, so this needs a change in what is saved, then a dev run.
3. **Repeat both on test once,** after the rules are fixed on dev.

## 4. Confidence handling

### 4.1 The four outcomes

| Outcome                | When, in the inspected code                                                                                                                                                                                       | Message designed for the child (not in code)                            | Counts as an attempt                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Invalid                | The upload cannot be decoded (`AudioError`, the API answers "record again"), or the gate's `quality` is not `ok`                                                                                                  | `FEEDBACK_AUDIO_UNCLEAR` or `FEEDBACK_AUDIO_TOO_LONG`                   | No (VAL-014); nothing is saved                                     |
| Uncertain              | A finding below the threshold (default 0.95) or with an always-uncertain code; a looping whisper output; the API fallback when the AI fails (§7.1, R4)                                                            | `FEEDBACK_TEACHER_REVIEW`; `FEEDBACK_ANALYSIS_DELAYED` for the fallback | Yes. Escalation to the teacher is designed, not implemented (§7.1) |
| Clear error            | A finding at or above the threshold whose category stops the child's level; today only `ERR_MEM_OMISSION` and `ERR_MEM_SUBSTITUTION` (whisper-quran decides alone, and `ERR_MEM_INSERTION` never stops the child) | The finding's message, and the word is replayed                         | Yes                                                                |
| Accepted (policy pass) | `quality` is `ok`, no finding is uncertain, no finding stops the level                                                                                                                                            | `FEEDBACK_CORRECT_EXCELLENT`                                            | Yes                                                                |

A finding below the threshold never becomes `accepted`: `decide()` checks uncertainty first.

**Which threshold.** `DEFAULT_THRESHOLD` is 0.95 (`policy.py`), and the `CONFIDENCE_THRESHOLD`
setting overrides it. The pipeline calls `decide()` without an explicit threshold (`pipeline.py`),
so `decide()` reads the setting on every call. A finding with a confidence strictly below that value
makes the decision `uncertain`. The check applies to findings only; matched words make no finding
and are not checked (C1).

**What `accepted` means.** `accepted` means the attempt passed the current decision policy: no
finding was uncertain and none stopped the child at that level. It does not mean the result has no
findings, or that the recitation was free of errors. An `accepted` result can still carry
non-blocking findings as notes, each with its own message, such as a `NOT_YET_APPROVED` reminder
(`test_accepted_keeps_findings_as_notes_with_their_own_message`, §4.2; §6.3 rule 2). It also
depends on what was examined (C1 to C3). The "Accepted (policy pass)" row above is this policy
outcome. Its designed message, `FEEDBACK_CORRECT_EXCELLENT`, is not changed here; whether that
wording fits a policy pass that does not prove an error-free recitation is a design and teaching
point for Mohammad's review.

**Implemented in the inspected code versus designed:**

- **Saved attempts:** `QuranAttempt` is written only by `createRecitationAttempt`
  (`apps/api/src/controllers/recitationController.js`). No teacher-review route, queue or screen
  exists in the inspected code, so "goes to the teacher" is designed (taxonomy §4), not implemented.
- **Messages:** no code maps a `decision` to a child-facing message, and no app screen shows or
  plays one. The only message logic in the code is in `decide()`: when the decision is `uncertain`,
  every finding's `messageKey` is replaced with `FEEDBACK_TEACHER_REVIEW`. A result with no findings
  (`accepted` with no findings, a looping whisper output, the API fallback) carries no `messageKey`
  at all. A `messageKey` in a result does not mean the app shows or plays it; the third column above
  is the design (taxonomy §3), not the app's behaviour.

### 4.2 Gaps found

- **C1. A word heard with low confidence can still be `accepted`.** whisper-quran makes a finding
  only for a word that differs (`compare_words`); a word that matches makes no finding, and
  `decide()` reads only findings. So a reading whose words all matched is `accepted` whatever their
  confidence was. This is the one path **inside `decide()`** where an unsure result can become
  `accepted`. Two other paths outside it lead to an `accepted` that the evidence does not support:
  C2 (pronunciation not examined) and C3 (poor audio missed by the gate). How often C1 happens is not
  known: the saved outputs keep findings only (§3.5, step 2).
- **C2. "Accepted" at intermediate and advanced does not mean the pronunciation was checked.** Since
  ADR-0011 only whisper-quran's findings decide, so letter, vowel and tajweed errors are not looked
  at in the decision. ADR-0011 accepted this until week 6.
- **C3. The gate does not see what the teacher calls poor audio** (week 4 §4: 6 of 6 passed). Such a
  recording is analysed as if it were clear. The teacher's `poor_audio` label (taxonomy §4.2) is the
  only backstop.
- **C4. An omission's confidence comes from other words.** For a pure deletion (a skipped word with
  nothing said in its place) the finding takes the lowest confidence of the said words just before
  and after the gap, or 0 when there are none. For a skipped word inside a replaced span (more
  reference words than said words), it takes the lowest confidence of the replacing words
  (`said_start..said_end`) (`compare_words`, `finding_confidence`). Either way it says how sure the
  model was of other words, not that the word was missing.
- **C5. The threshold in force is not stored with the attempt.** The saved result keeps model,
  version, decision, quality and findings (`QuranAttempt.js`), but not `POLICY_VERSION` or the
  threshold. After the week 7 change, an old `uncertain` cannot be explained from the attempt. More
  generally, the threshold used for an attempt cannot be reliably reconstructed from the attempt
  alone unless that threshold is available independently: the default is 0.95
  (`DEFAULT_THRESHOLD`), but the `CONFIDENCE_THRESHOLD` setting overrides it (§7.2). Under the
  current pipeline the reason R1 can still be inferred; what needs that threshold is telling which
  findings were below it (§7.2).
- **C6. A looping whisper output leaves no reason.** It is saved as `uncertain`, `quality: ok`, no
  findings and no `aiFailure`, so a teacher would see an unsure ayah with nothing to explain it.

**The unit tests behind these behaviours.** These tests pin what the code does; they say nothing
about how the models do on real recordings:

| Behaviour                                                                                                                                 | Test                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| No findings gives `accepted` (the decision side of C1)                                                                                    | `test_no_findings_is_accepted` (`services/ai/tests/test_policy.py`)                    |
| `uncertain` only strictly below the threshold; a finding exactly at it is trusted (`error`)                                               | `test_a_finding_exactly_at_the_threshold_is_trusted` (`test_policy.py`)                |
| An `accepted` keeps a finding as a note with its own message (§6.3 rule 2; the test uses `ERR_TAJ_MADD_SHORT`, a `NOT_YET_APPROVED` code) | `test_accepted_keeps_findings_as_notes_with_their_own_message` (`test_policy.py`)      |
| A pure deletion rests on the said words around the gap (C4)                                                                               | `test_a_skipped_word_rests_on_the_said_words_around_the_gap` (`test_whisper_words.py`) |
| A skipped word inside a replaced span rests on the replacing words (C4)                                                                   | `test_fewer_said_words_in_a_changed_part` (`services/ai/tests/test_whisper_words.py`)  |

- **Run for this document:** the three `test_policy.py` tests above were run on 2026-12-01 and
  passed.
- **Not run for this document:** the two `test_whisper_words.py` tests above could not be run,
  because the module imports `torch`, which is not installed on this machine. They were read only;
  their result is not known here and they are not reported as passing.
- **What they do not show:** passing unit tests prove the implemented logic, on hand-made findings
  and word lists. They do not show that the confidence values are calibrated, that 0.95 is the right
  threshold, or how accurate either model is on children's recordings. That evidence comes only
  from the evaluation set (§3.1, §5).

### 4.3 Proposed rules 🔶

1. **An unsure result is never `accepted`.** For C1: a matched word heard below the threshold makes
   the ayah `uncertain`, like a finding does. Needs Qussai (how to get and save the confidence of
   matched words) and the measurement of §3.5 step 2 before it is switched on, so the uncertain rate
   is known first.
2. **Say what "accepted" covers.** Until muaalem's findings come back (week 6), teacher and parent
   views describe an intermediate or advanced `accepted` as "no word error found", not as correct
   pronunciation. The child's message does not change.
3. **Keep the reason with the attempt** (C5, C6): the policy version and threshold, and why an ayah
   is `uncertain`. This is a contract change, for Qussai to coordinate with Mousa (backend); until
   then a teacher view could work the reason out as in §7.2: R2 and R4 from the stored fields, R1
   and R3 by inference under the current pipeline; which findings were below the threshold only if
   the threshold used at the time is known (C5).

## 5. The evaluation set: gaps that limit this week's questions

Facts from `docs/ai/week-4-evaluation.md` §1 and §7, against the dataset doc B.2 and B.6:

- 17 children (age 6-8: 4, 9-11: 5, 12-14: 8) and 425 recordings, against 30 children and 750
  recordings planned.
- One teacher, one round, against two teachers and a reviewer; no agreement (kappa) measured.
- Split by child: test 11, dev 6, train 0. No device data. No seeded adult recordings.

Teacher labels per code. **Source:** a copy of the labelling sheet dated 2026-11-23, kept outside
the repository (all 425 recordings). They are not counted from the frozen `labels.jsonl` and still
need checking against it on the GPU machine; no one reviewing the repository can reproduce them
from it. Counts: `ERR_TAJ_QALQALA_OMIT` 75, `ERR_TAJ_GHONNA_OMIT` 44, `ERR_PRON_LETTER_SUB` 36,
`ERR_MEM_OMISSION` 28, `ERR_TAJ_UNMAPPED` 17, `ERR_PRON_HARAKA` 15, `ERR_TAJ_MADD_SHORT` 7,
`ERR_PRON_MADD_ASLI_SHORT` 5, `ERR_MEM_SUBSTITUTION` 4, `ERR_MEM_INSERTION` 1. Of 1,649 words:
1,404 `correct`, 221 `needs_practice`, 24 `poor_audio` (6 recordings).

| #   | Gap                                                                                                                                                                                                                                                                                | Limits                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| E1  | Word-by-word results are reported for 4 codes only. The three most labelled pronunciation and tajweed codes are qalqala (75), ghunna (44) and letter substitution (36): ghunna has a per-code count, qalqala and letter substitution have none. Vowel errors (15) have none either | The rule of §6.3 (which codes may be shown)    |
| E2  | The confidence of matched words is not saved                                                                                                                                                                                                                                       | Measuring gap C1                               |
| E3  | Few stopping errors on test (5 and 15 of 272), so one recording changes the test false-accept rate by about 0.07 to 0.20 (week 4 §3)                                                                                                                                               | Confirming any threshold on test               |
| E4  | Only 4 children aged 6-8, one of them in dev                                                                                                                                                                                                                                       | Any rule or message tuned for the youngest     |
| E5  | One teacher's labels only                                                                                                                                                                                                                                                          | Every rate (labelling errors are not measured) |
| E6  | The gate change to 10 dB was justified on all 425 recordings, test included; the 95% ranges and the §5 table of the week 4 report are not computed by code in the repository                                                                                                       | Reproducing and trusting the week 4 report     |

E6 and the other points of Ismail's week 4 review are in `docs/ai/week-4-evaluation-review.md`.

## 6. Mapping provider outputs to learner-friendly tajweed feedback

### 6.1 The chain

Provider output → our code (muaalem: `error_code()`; whisper-quran: `compare_words()`) → category
and message key (`CODES` in `policy.py`) → whether it stops the child at the level (`stops_child()`)
→ the message text (`safe_messages_v1_1.json`). The texts follow the writing rules of taxonomy §3.
No app screen shows or plays the texts yet (§4.1).

### 6.2 Per code: what reaches the result today, and the evidence

| Code                       | Produced by   | Reaches the result today                                                                                                                           | Evidence (week 4 unless noted)         | Message key                       |
| -------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------- |
| `ERR_MEM_OMISSION`         | whisper-quran | Yes                                                                                                                                                | Memorization false accept 0 of 16 (§3) | `FEEDBACK_WORD_MISSED`            |
| `ERR_MEM_SUBSTITUTION`     | whisper-quran | Yes                                                                                                                                                | Same                                   | `FEEDBACK_WORD_DIFFERENT`         |
| `ERR_MEM_INSERTION`        | whisper-quran | As a note only; never stops (not approved). Below the threshold (default 0.95) it makes the ayah `uncertain`, because uncertainty is checked first | Dev: 1 finding, 0 right (§5)           | `FEEDBACK_WORD_DIFFERENT`         |
| `ERR_PRON_LETTER_SUB`      | muaalem       | No: logged only (ADR-0011)                                                                                                                         | No per-code result                     | `FEEDBACK_LISTEN_AND_REPEAT_WORD` |
| `ERR_PRON_HARAKA`          | muaalem       | No: logged only                                                                                                                                    | No per-code result                     | `FEEDBACK_CHECK_HARAKA`           |
| `ERR_PRON_MADD_ASLI_SHORT` | muaalem       | No; not approved (taxonomy 5.2)                                                                                                                    | Dev: teacher 4 words, 0 findings (§5)  | `FEEDBACK_LISTEN_AND_REPEAT_WORD` |
| `ERR_TAJ_MADD_SHORT`       | muaalem       | No; reminder only (`NOT_YET_APPROVED`)                                                                                                             | Dev: 7 findings, 0 right (§5)          | `FEEDBACK_MADD_REMINDER`          |
| `ERR_TAJ_GHONNA_OMIT`      | muaalem       | No; never produced (`quran-transcript` 0.6.4)                                                                                                      | Dev: teacher 21 words, 0 findings (§5) | `FEEDBACK_GHUNNA_REMINDER`        |
| `ERR_TAJ_QALQALA_OMIT`     | muaalem       | No: logged only                                                                                                                                    | No per-code result                     | `FEEDBACK_QALQALA_REMINDER`       |
| `ERR_TAJ_UNMAPPED`         | muaalem       | No: logged only; would make the ayah `uncertain`                                                                                                   | —                                      | `FEEDBACK_TEACHER_REVIEW`         |
| `ERR_TECH_MODELS_DISAGREE` | combining     | No: evaluation only since ADR-0011                                                                                                                 | —                                      | `FEEDBACK_TEACHER_REVIEW`         |

So today **no pronunciation or tajweed finding reaches the result**: the tajweed messages of
taxonomy §3 are mapped, but nothing in the service produces them.

### 6.3 Proposed rule for showing a code 🔶

When muaalem's findings come back (week 6, week 4 report §9 question 4):

1. **A pronunciation or tajweed code reaches a child only after its word-by-word precision is
   measured on dev and accepted.** Until then the finding goes to the teacher's log only. The
   acceptance level is Mohammad's (§10); no number is proposed here.
2. **Codes off today stay off.** `NOT_YET_APPROVED` stops a code from stopping the child, but
   `decide()` still returns the finding with its message, as a note. With muaalem back, the madd
   reminder (0 of 7 right on dev) would reach children as a note. It should not.
3. **Tajweed reminders only for the rules taught in the lesson**, so the youngest children are not
   given many reminders at once. This depends on the per-lesson targets file of taxonomy §2.1, which
   exists only as a shape (no values yet). Today the pipeline passes no targeted codes to `decide()`
   (`pipeline.py`), so the advanced level behaves like intermediate (also seen in week 4 §3:
   "Intermediate and advanced give the same numbers").
4. **The messages stay as they are** (taxonomy §3): one idea, no grammar terms except the rule being
   taught, no mastery claim, the same for every age. Age bands get no separate texts: the 6-8 band
   has 4 children, too few to tune anything (E4).

### 6.4 Where taxonomy §1.4 and `error_code()` differ

Taxonomy v1.4 (`docs/ai/tajweed_taxonomy_and_feedback.md` on this branch) §1.4 says the mapping is
implemented in `error_code()` (`services/ai/app/adapters/muaalem.py`). Read against that code, the
§1.4 table leaves out three things. The taxonomy is not changed here; this is for its next version.

1. **Ghunna has no row.** `error_code()` maps a first rule of `Ghonnah` or
   `MoshaddadOrModghamNoonRule` to `ERR_TAJ_GHONNA_OMIT` (`muaalem.py:101-102`). §1.4 mentions this
   only in mapping rule 5 (not produced with `quran-transcript` 0.6.4), not in the table.
2. **An over-long madd has no row.** When muaalem heard a madd held longer than expected,
   `madd_code()` returns `ERR_TAJ_UNMAPPED` (`muaalem.py:113-114`), not `ERR_TAJ_MADD_SHORT` as the
   table's madd row would suggest. (The aarid tolerance, no finding from 2 counts, is in the table.)
3. **Only the first rule is read.** `error_code()` looks only at `ref_tajweed_rules[0]`
   (`muaalem.py:97`). If muaalem tags a sound with several rules, the others are not used; how
   often that happens is not known.

## 7. Teacher escalation

### 7.1 The reasons

| #   | Reason                                 | Trigger                                                                                                                                                                                                                                                     | Rule                                                                                                                                                                                                                                                                 | In the inspected code                                                                                                                                                            | Message designed for the child (not in code) |
| --- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| R1  | Low confidence                         | A finding below the threshold (default 0.95; §4.1)                                                                                                                                                                                                          | FR-QUR-006, VAL-006; taxonomy §4 rule 1                                                                                                                                                                                                                              | The `uncertain` decision: yes (`decide()`). Delivery to a teacher: no                                                                                                            | `FEEDBACK_TEACHER_REVIEW`                    |
| R2  | A code that always goes to the teacher | `ERR_TAJ_UNMAPPED`, `ERR_TECH_MODELS_DISAGREE`                                                                                                                                                                                                              | Taxonomy §1.4 and §4 rule 2                                                                                                                                                                                                                                          | The decision: yes, but not produced today. Delivery to a teacher: no                                                                                                             | `FEEDBACK_TEACHER_REVIEW`                    |
| R3  | The model looped                       | whisper-quran did not finish (`Runaway`)                                                                                                                                                                                                                    | Contract: uncertain                                                                                                                                                                                                                                                  | The decision: yes (`pipeline.py`). Delivery to a teacher: no                                                                                                                     | `FEEDBACK_TEACHER_REVIEW`                    |
| R4  | The AI failed                          | No valid answer from the AI service: a timeout (`AI_TIMEOUT_MS`, at most 20 s), the service unreachable, a 5xx error (including a muaalem crash: `MODEL_FAILED`, HTTP 500, saved as `ai_error`), a request it refused (`bad_request`), or an invalid result | CRS FR-QUR-006, NFR-PERF; Architecture §4                                                                                                                                                                                                                            | The fallback: yes (`aiClient.js`, saved with `aiFailure`). Delivery to a teacher: no                                                                                             | `FEEDBACK_ANALYSIS_DELAYED`                  |
| R5  | Model switched off                     | Kill switch                                                                                                                                                                                                                                                 | Architecture §4; NFR-AI-002                                                                                                                                                                                                                                          | No (Qussai, week 5)                                                                                                                                                              | Not decided                                  |
| R6  | Session time is up                     | 10 minutes                                                                                                                                                                                                                                                  | FR-QUR-007; taxonomy §4 rule 3                                                                                                                                                                                                                                       | Not implemented: no session timeout or resume found in the inspected code. Open: a recording in progress at the limit (`docs/ai/teacher-escalation-acceptance-criteria.md` §4.2) | `FEEDBACK_SESSION_TIMEOUT`                   |
| R7  | Repeated wrong readings                | The second wrong reading of an ayah (Qur'an recitation only; see the note below on Arabic self-practice)                                                                                                                                                    | 🔶 Taxonomy §4.1 change request; Ismail's decision in `docs/ai/arabic-word-stage-feedback.md` §1.1 item 7 (separate branch `docs/week5-arabic-words-feedback`, PR status unverified; not on `main` or this branch), which needs Mohammad's approval there as item M1 | No                                                                                                                                                                               | `FEEDBACK_RETRY_LIMIT_MOVE_ON` 🔶            |

- **Implemented versus designed:** the code makes the `uncertain` decision (R1 to R3) and the
  fallback (R4) and saves them in the attempt. Nothing in the inspected code delivers them to a teacher: no
  teacher-review route, queue or screen exists, and `QuranAttempt` is written only by
  `createRecitationAttempt`. The last column is the design of taxonomy §3; no code shows or plays
  these messages (§4.1).
- A quality rejection is not escalated: it is not an attempt, nothing is saved, and the child
  records again. What happens after several rejections in a row is not defined anywhere (§11).
- **No place for the teacher's label.** The `QuranAttempt` schema (`QuranAttempt.js`) has no field
  for the teacher's review label (taxonomy §4.2) or an override of the AI result. This document did
  not check whether another model could hold them.
- **The principle, kept separate.** A model result is always preliminary (NFR-AI-001, as quoted in
  `docs/ai/genai_and_safety_boundaries.md`; the CRS text itself was not checked). That principle is
  why a teacher's judgement matters; it is not read here as requiring any particular storage field
  or override mechanism.
- **R7 and where its source is.** `docs/ai/arabic-word-stage-feedback.md` is on the branch
  `docs/week5-arabic-words-feedback` (checked: `origin/docs/week5-arabic-words-feedback` has the
  file), a separate branch; it is not on `main` or on this branch. Whether a pull request for that
  branch is open is unverified (not checked for this document). The
  taxonomy on this branch is v1.4 (2026-11-23), from before its items 5.9 to 5.11, which are on that
  branch (v1.5).
- **R7 is for Qur'an recitation only.** In that document's §1.1 item 7, the referral after a second
  wrong reading applies to the Qur'an path. In Arabic self-practice the child practises alone and,
  after the second attempt, moves on to the next word with no teacher referral. Both are Ismail's
  decisions that still need Mohammad's approval there (M1 for the Qur'an path, M3 for Arabic
  self-practice). Nothing here changes either.

### 7.2 How a teacher could tell the reason 🔶

There is no reason field in the result. From what an attempt stores (`QuranAttempt.js`), a teacher
review screen (SCR-T02; none exists in the inspected code) could show the reason without a contract change:

| What the attempt holds                                          | Reason shown                                                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `aiFailure` set, `model: none`                                  | R4, with the failure kind (`timeout`, `unreachable`, `ai_error`, `bad_request`, `invalid_result`)                                      |
| A finding with `ERR_TAJ_UNMAPPED` or `ERR_TECH_MODELS_DISAGREE` | R2                                                                                                                                     |
| `uncertain`, findings, no `aiFailure`                           | R1 (inferred under the current pipeline); which findings were below the threshold only if the threshold used at the time is known (C5) |
| `uncertain`, `quality: ok`, no findings, no `aiFailure`         | R3 (inferred: C6)                                                                                                                      |

- **The R1 row is an inference; naming the findings needs the threshold.**
  - **Inferring R1:** under the current pipeline, `decide()` receives only whisper-quran's findings
    (`pipeline.py`), which are `ERR_MEM_*` codes; the two always-uncertain codes (`ALWAYS_UNCERTAIN`
    in `policy.py`) cannot come from that path. So a saved `uncertain` attempt with findings and no
    `aiFailure` can be inferred to be R1. Like R3, this holds only for the current pipeline and
    should not be assumed for a later one.
  - **Identifying the findings below the threshold:** this needs the threshold used when the
    attempt was decided, available independently (for example from a record of the setting over
    time). The findings keep their `code` and `confidence`, but their `messageKey` is replaced with
    `FEEDBACK_TEACHER_REVIEW` when the decision is `uncertain`. The default is 0.95
    (`DEFAULT_THRESHOLD` in `policy.py`), but the `CONFIDENCE_THRESHOLD` setting overrides it, so
    the default alone does not prove which value decided a given attempt (C5).
- **The R3 row is an inference.** It holds only for the current pipeline, where a looping whisper
  output is the only way to an `uncertain` result with no findings and no `aiFailure`. It breaks if
  the code changes; a stored reason (§4.3 rule 3) would remove the need for it.
- **The child never hears the reason**, only the message, which never blames the child.
- **The teacher sees the reason and the word** (from `wordIndex`), then gives one of the labels of
  taxonomy §4.2 (`correct`, `needs_practice`, `poor_audio`). These are the teacher's label values,
  not system decisions: the teacher's `correct` is not the same as the system's `accepted` (the
  "Accepted (policy pass)" outcome of §4.1).
- This table is a proposal for the screen; the screen and the workflow are not Ismail's to build.
  The teacher-review workflow is Mousa's; the owner of the screen or app requires team confirmation.

## 8. Summary of findings

1. The pipeline separates an invalid recording, an unsure result, a clear error and a policy pass
   (`accepted`: nothing uncertain and nothing that stops the level, which does not prove an
   error-free recitation), and a finding below the threshold never becomes `accepted` (§4.1).
2. **One path inside `decide()` can turn doubt into `accepted`:** matched words are not checked for
   confidence (C1). C2 and C3 also lead to an `accepted` the evidence does not support.
3. **No pronunciation or tajweed finding reaches the result today** (§6.2), and when it comes back,
   only codes measured to work should be shown (§6.3).
4. The evaluation set cannot yet say which tajweed codes work (E1) or how often C1 happens (E2).
5. The `uncertain` decisions and the fallback are in the code, but nothing delivers them to a
   teacher, and the attempt does not record the reason; a teacher view could work out most reasons
   (§7.2). R2 and R4 can be worked out from the stored fields, and R1 and R3 by inference under the
   current pipeline; which findings were below the threshold can be told only if the threshold used
   at the time is known, since it is not stored (C5).

## 9. For Qussai 🔶

| #   | Question                                                                                                                                           | See         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| QS1 | Can whisper-quran give, and the saved outputs keep, the confidence of words it heard as correct? (C1, E2)                                          | §4.2, §3.5  |
| QS2 | Should a low-confidence matched word make the ayah `uncertain`, once the uncertain rate it causes is measured on dev?                              | §4.3 rule 1 |
| QS3 | Is the confidence of other words the right confidence for an omission? (C4)                                                                        | §4.2        |
| QS4 | Storing the policy version, the threshold and an uncertain reason with the attempt (C5, C6), with Mousa (backend)                                  | §4.3 rule 3 |
| QS5 | A per-code, word-by-word count in `evaluation.py`, run on the week 4 saved outputs (E1)                                                            | §3.5        |
| QS6 | Keeping `NOT_YET_APPROVED` and unmeasured codes out of the child's result when muaalem comes back                                                  | §6.3        |
| QS7 | What the child hears and what the teacher sees when a model is switched off (R5)                                                                   | §7.1        |
| QS8 | **For Mousa** (teacher-review workflow), with Qussai for the AI result-contract fields: whether the teacher review can show the reasons as in §7.2 | §7.2        |

## 10. For Mohammad 🔶

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                             | See      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| MD1 | The precision a pronunciation or tajweed code must reach on dev before a child hears it                                                                                                                                                                                                                                                                                                                                                                              | §6.3     |
| MD2 | Whether an intermediate or advanced `accepted` that does not check pronunciation is acceptable for the pilot (ADR-0011, C2)                                                                                                                                                                                                                                                                                                                                          | §4.2     |
| MD3 | The B.8 targets (still the starting targets; week 4 report §9 question 1)                                                                                                                                                                                                                                                                                                                                                                                            | §5       |
| MD4 | The attempt limit for Qur'an recitation only; Arabic self-practice moves on after the second attempt with no teacher referral, a separate item (M3) in that document (taxonomy §4.1; Ismail's decision, `docs/ai/arabic-word-stage-feedback.md` §1.1 item 7, approval item M1; that document is on the separate branch `docs/week5-arabic-words-feedback`, PR status unverified, not yet on `main` or this branch, whose taxonomy is v1.4, before items 5.9 to 5.11) | §7.1, R7 |
| MD5 | Consent and recordings for more children, above all aged 6-8, and a second teacher (week 4 report §9 question 2)                                                                                                                                                                                                                                                                                                                                                     | §5       |

## 11. Still open with Ismail

- What happens after several quality rejections in a row (§7.1).
- The per-code analysis of §3.5, once QS5 exists and the saved outputs can be read on the GPU
  machine.
- Confirming the label counts of §5 against the frozen `labels.jsonl`.
- The review of the messages inside the app (Roadmap week 5), once a screen shows them.
