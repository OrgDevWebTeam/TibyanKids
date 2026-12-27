# AI week 6: second evaluation report, Quran accuracy and the gaps for AI-05

- Owner: Ismail (AI 2). Written: 2026-12-07. Ticket AI-07.
- **No new measurement.** No model was run and no recording or label was opened for this report.
  Every number is copied from a file on `main`, with its section:
  [week-4-evaluation.md](week-4-evaluation.md) (W4), [week-5-report.md](week-5-report.md) (W5) and
  [model-register.md](model-register.md) (MR). No rate is computed here.
- Used by: Qussai's fine-tune decision (AI-05). This report states facts and gaps; it does not
  recommend a decision.
- Agreed with Qussai: the week 4 frozen dataset; the analysis is on dev; test stays untouched (it was
  evaluated once, in week 4, and its numbers are only quoted here, never used for tuning).

Numbers only. No child's words, no teacher's notes and no recording are in this report.

## 1. What was measured, and what was not

| Item           | Value                                                                                                                         | Source           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| New model run  | None                                                                                                                          | -                |
| Children       | 17 (age 6-8: 4, 9-11: 5, 12-14: 8), 25 ayat each, 425 recordings                                                              | W4 §1            |
| Labels         | One teacher (`TCH_01`), every word of every recording: 1649 words                                                             | W4 §1            |
| Split          | By child: test 11 (5 / 3 / 3), dev 6 (3 / 2 / 1), train 0                                                                     | W4 §1            |
| Dataset        | Frozen on 2026-11-24 (SHA-256 of `recordings.jsonl` and `labels.jsonl` in `splits.json`)                                      | W4 §1            |
| Main model     | `tarteel-ai/whisper-base-ar-quran`, revision `5c3c53fdf9272c4f6ee0bee09a1e5a4a615ee25c` (W4 writes `@5c3c53fdf927`), at 0.95  | W4 §1, §2; MR §1 |
| Other model    | `quran-muaalem` 0.3.0, `obadx/muaalem-model-v3_2`, revision `01a1ef9fbe40d144ef845101e89ff924aed3fef5` (logged, not deciding) | W4 §1, §6; MR §1 |
| Model run used | `outputs/2026-11-24-snr10`: the gate and both models once on all 425, gate at 10 dB                                           | W4 §1            |
| Targets        | The B.8 starting targets (not approved): false reject ≤ 0.05, false accept on memorization ≤ 0.15, uncertain ≤ 0.30           | W4 §1            |
| Word check     | `Systran/faster-whisper-large-v3`, revision `edaa852ec7e145841d8ffdb056a99866b5f0a478`, on the 97 reference words             | W5 §3; MR §1     |

Not measured: a second teacher's labels, device type (no `device` in `speakers.csv`), children's
single words (W5 §7, ADR-0010 question 1), and any teacher decision made in the app (§7).

## 2. Definitions

From W4 §3, quoted: rates are "per recording that passed the gate and that the teacher did not mark
`poor_audio`. **False reject:** the child is stopped although the teacher found no stopping error.
**False accept:** the child goes on although the teacher found one. **Uncertain:** the ayah goes to
the teacher."

The ticket's false-positive/negative analysis is reported here as false accepts and false rejects,
to avoid ambiguity (in error-detection terms a false positive is a false reject).

**What teacher notes can and cannot measure (BE-10).** The API makes a note only for an `uncertain`
ayah and for a sample of `accepted` ones (`apps/api/src/features/teaching/services/noteRules.js`, `notesFor`), never for
an `error`. So:

- **False rejects cannot be measured from notes.** They come only from the week 4 evaluation set.
- From notes, a **false accept** is a `review_sample` note (the model accepted) that the teacher
  marked `needs_practice`.
- From notes, an **unneeded teacher review** is an `uncertain_ayah` note the teacher marked
  `correct`.

## 3. Gap table for AI-05

whisper-quran `tarteel-ai/whisper-base-ar-quran@5c3c53fdf927`, threshold 0.95, **dev** (146
recordings analysed). Values and 95% ranges (Wilson score interval) from W4 §3, "How sure these
numbers are" and "By age band". Sweep rows from W4 §3, "Dev sweep (146 recordings), the best row of
each model".

**Clear gap?** is "yes" only if the whole 95% range is beyond the target, and "not enough evidence"
if the range spans it.

| Metric (dev)                | Count, rate, 95% range       | Target                                  | Clear gap?                                           | Can the threshold fix it? (existing sweep rows only)                                                                                                                                                                        |
| --------------------------- | ---------------------------- | --------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| False reject, beginner      | 8 of 135, 0.059, 0.030-0.113 | ≤ 0.05                                  | Not enough evidence (the range spans 0.05)           | Higher threshold lowers it, at a cost: whisper-quran at 0.99 gives 0.037 with uncertain 0.45; at 0.70, 0.170 with uncertain 0.31                                                                                            |
| False reject, intermediate  | 5 of 111, 0.045, 0.019-0.101 | ≤ 0.05                                  | Not enough evidence (the range spans 0.05)           | Same trade-off: at 0.99, 0.018 with uncertain 0.45; at 0.70, 0.135 with uncertain 0.31                                                                                                                                      |
| False accept, memorization  | 0 of 11, 0.0, 0.0-0.259      | ≤ 0.15                                  | Not enough evidence (the range spans 0.15)           | No change in the sweep: whisper-quran's FA memorization is 0.0 / 0.0 at 0.70, 0.95 and 0.99                                                                                                                                 |
| False accept, pronunciation | 7 of 28, 0.25, 0.127-0.434   | None set ("-" in W4)                    | No target to compare with                            | No: whisper-quran's FA intermediate is 0.20 at 0.70, 0.95 and 0.99. Lower rows are other models, not thresholds: combined at 0.95, 0.029 with uncertain 0.64; quran-muaalem at 0.95, 0.14 with uncertain 0.53               |
| False accept, intermediate  | 7 of 35, 0.20, 0.100-0.359   | None set ("-" in W4)                    | No target to compare with                            | As the row above                                                                                                                                                                                                            |
| Uncertain, overall          | 62 of 146, 0.42, 0.347-0.506 | ≤ 0.30                                  | **Yes** (the whole range is above 0.30)              | Not with whisper-quran's rows: the lowest is 0.31 at 0.70, where false reject is 0.170 / 0.135. W4 §3: "No model met all three targets at any threshold from 0.50 to 0.99. Lowering false rejects always raised uncertain." |
| Uncertain, age 6-8          | 22 of 24, 0.92, 0.742-0.977  | None for the band ("-"); overall ≤ 0.30 | No band target. Whole range above the overall ≤ 0.30 | Not known: the sweep has no rows by age band                                                                                                                                                                                |

**Age 6-8 row:** the dev value rests on one child ("Dev has only one child aged 6-8", W4 §3). For
context only, the test value for the same band is 0.53 (W4 §3, "By age band"; test was evaluated
once and is quoted only).

Read with W4 §3: "The ranges are wider than the gaps to the targets, so neither "meets the target"
nor "just misses it" can be read from one number." Intermediate and advanced give the same numbers,
"because no lesson targets a tajweed rule in this evaluation" (W4 §3).

The full whisper-quran sweep rows, for comparison (W4 §3, dev, 146 recordings):

| Model, threshold    | FR beginner / intermediate | FA memorization | FA intermediate | Uncertain |
| ------------------- | -------------------------- | --------------- | --------------- | --------- |
| whisper-quran, 0.70 | 0.170 / 0.135              | 0.0 / 0.0       | 0.20            | 0.31      |
| whisper-quran, 0.95 | 0.059 / 0.045              | 0.0 / 0.0       | 0.20            | 0.42      |
| whisper-quran, 0.99 | 0.037 / 0.018              | 0.0 / 0.0       | 0.20            | 0.45      |

## 4. False accepts

whisper-quran `@5c3c53fdf927` at 0.95. W4 §3.

### By category

| Category      | Dev                                       | Test (evaluated once, quoted only)        | Source                     |
| ------------- | ----------------------------------------- | ----------------------------------------- | -------------------------- |
| Memorization  | 0 of 11, 0.0, 0.0-0.259                   | 0 of 5, 0.0, 0.0-0.434                    | W4 §3, "How sure"          |
| Pronunciation | 7 of 28, 0.25, 0.127-0.434                | 3 of 10, 0.30, 0.108-0.603                | W4 §3, "How sure"          |
| Tajweed       | Not a false accept at any level evaluated | Not a false accept at any level evaluated | W4 §3 (no targeted lesson) |

- **Memorization:** W4 §3: "0 of 16 on dev and test together still fits a true rate up to 0.19,
  above the 0.15 target. "Not seen to fail" is what can be said, not "meets the target"."
- **Pronunciation:** W4 §3: "The false accepts at intermediate are pronunciation errors:
  whisper-quran writes down words, so a wrong vowel or letter is caught only when it changes the
  word."
- **Tajweed:** tajweed errors do not stop the child at beginner or intermediate, and no lesson
  targeted a tajweed rule, so no tajweed false accept is counted. The models also do not produce
  the codes: on dev the teacher marked 21 ghunna words and no model flagged one (W4 §5).

### By age band (FA intermediate)

| Split | 6-8           | 9-11           | 12-14          | Source               |
| ----- | ------------- | -------------- | -------------- | -------------------- |
| dev   | 0.20 (1 of 5) | 0.09 (1 of 11) | 0.26 (5 of 19) | W4 §3, "By age band" |
| test  | 0.13 (1 of 8) | 0.67 (2 of 3)  | 0.0 (0 of 4)   | W4 §3, "By age band" |

Every cell rests on 19 recordings or fewer.

### Other ways an error can be let through

- **Poor audio the gate passes:** the teacher marked 6 recordings `poor_audio` (3 dev, 3 test), and
  the gate passed all 6 (W4 §4). They are left out of the rates above, but in the app such a
  recording is analysed as if it were clear.
- **Pronunciation not checked in the decision (gap C2):** whisper-quran decides alone since OD-02
  (W4 §2: "`whisper-quran` decides alone"), and "a wrong vowel or letter is caught only when it
  changes the word" (W4 §3). So `accepted` at intermediate and advanced does not mean pronunciation
  was checked.
- **A matched word heard with low confidence is still `accepted` (gap C1).** In
  `services/ai/app/adapters/whisper_quran.py`, `compare_words()` makes an error only for skipped,
  replaced or extra words (the `delete`, `replace` and `insert` operations); a word read as written
  makes none, and `find_errors()` builds findings only from those errors, so a matched word's
  confidence is never checked for that word itself (it is read only as evidence for a neighbouring
  skipped word). The pipeline passes only these findings to `decide()`
  (`services/ai/app/pipeline.py`), and `decide()` in `services/ai/app/policy.py` checks the
  confidence of findings only: with no finding it returns `accepted`. How often this happens is not
  known.

## 5. False rejects and unneeded `uncertain`

whisper-quran `@5c3c53fdf927` at 0.95. W4 §3.

### False reject by level

| Split, level       | Analysed | Gold: no stop / stop | False reject | Source |
| ------------------ | -------- | -------------------- | ------------ | ------ |
| dev, beginner      | 146      | 135 / 11             | 0.059 (8)    | W4 §3  |
| dev, intermediate  | 146      | 111 / 35             | 0.045 (5)    | W4 §3  |
| test, beginner     | 272      | 267 / 5              | 0.0075 (2)   | W4 §3  |
| test, intermediate | 272      | 257 / 15             | 0.0039 (1)   | W4 §3  |

### By age band

| Split | Age band | Analysed | FR beginner | FR intermediate | Uncertain | Source               |
| ----- | -------- | -------- | ----------- | --------------- | --------- | -------------------- |
| dev   | 6-8      | 24       | 0.0         | 0.0             | 0.92      | W4 §3, "By age band" |
| dev   | 9-11     | 50       | 0.12        | 0.077           | 0.42      | W4 §3, "By age band" |
| dev   | 12-14    | 72       | 0.032       | 0.038           | 0.26      | W4 §3, "By age band" |
| test  | 6-8      | 73       | 0.014       | 0.015           | 0.53      | W4 §3, "By age band" |
| test  | 9-11     | 75       | 0.013       | 0.0             | 0.23      | W4 §3, "By age band" |
| test  | 12-14    | 124      | 0.0         | 0.0             | 0.17      | W4 §3, "By age band" |

W4 §3: "The youngest children are the hardest: the model is unsure on half to nine tenths of their
ayat, so their teacher reviews most of them. Dev has only one child aged 6-8."

### Unneeded `uncertain`

- **On the children's set:** W4 reports the uncertain rate over all analysed recordings (§3), not
  split by the teacher's label. How many `uncertain` ayat the teacher found correct is **not in any
  file on `main`**. Teacher notes will measure it (`uncertain_ayah` → `correct`, §7).
- **Quality gate:** at 10 dB the gate rejected 1 recording of 425, which the teacher said was fine
  (W4 §4).
- **Word check on the reference recitation:** the right word was `uncertain` 61 of 97 times, and the
  gate rejected 7 of 97 (6 `too_noisy`, 1 `silent`) (W5 §3).
- **muaalem's madd findings (not shown to the child):** on dev muaalem flagged 7 madd words, all
  wrong, against 1 marked by the teacher (W4 §5). muaalem does not decide since OD-02, and
  `ERR_TAJ_MADD_SHORT` is a reminder only (W4 §2), so these did not stop a child.

## 6. Quran accuracy review: what week 5 adds

The accuracy of Quran recitation checking on the children's recordings is in §3–§5; this section
adds the week 5 checks on the adult reference recitation (the word check and the kill-switch run).

| Check (W5)                               | Model and version                                           | Result                                                                       | Source |
| ---------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ |
| Word check, right word accepted          | `Systran/faster-whisper-large-v3@edaa852ec7e1`, exact match | 29 of 97 (30%)                                                               | W5 §3  |
| Word check, right word `uncertain`       | same                                                        | 61 of 97                                                                     | W5 §3  |
| Word check, wrong word accepted          | same                                                        | 0 of 97                                                                      | W5 §3  |
| Reference ayat with muaalem switched off | whisper-quran                                               | 75 `accepted` by whisper-quran, as with muaalem on (25 recordings, 3 levels) | W5 §4  |

The word check has no confidence threshold: a word is `accepted` only for exactly the expected
letters, otherwise `uncertain`, never `error` (W5 §2, decision 1). The revision is the one in MR §1,
"used by `POST /v1/arabic/word` since week 5".

**Limits (W5 §3, quoted):** "These are an adult reciter's words cut from flowing recitation. A child
reading one vowelled word sounds different, so 30% is not the children's number; their word set is
ADR-0010 question 1. What it shows: the check never accepted a wrong word, and a correct word that
is not heard exactly asks the child to read again instead of calling it wrong."

Also: "The reference check cannot show the threshold" (W4 §7): the 25 reference recordings give
the same output at all three levels, "because none of their findings lies between 0.70 and 0.95".
And the API does not call the word endpoint yet (W5 §7).

## 7. Teacher decisions (AI-08)

The export of teachers' decisions on notes is on `main` (merged in #140):

- `apps/api/scripts/export-teacher-labels.js` reads the closed notes and their attempts and writes
  one row per decided attempt with the fields of `LABEL_FIELDS` (`apps/api/src/features/teaching/services/teacherLabels.js`):
  `attemptId, surah, ayah, level, source, aiDecision, model, modelVersion, decision, errors,
audioUsable, errorCodes, categories`. `errors` holds the teacher's `{ wordIndex, code }` pairs (only
  for `needs_practice`, once each, sorted by word). No family, child or teacher id.
- The run also counts what it leaves out, including `droppedPairs` (a pair whose `wordIndex` is not
  a whole number from 1).
- Its confusion summary, per model and version: model decision × teacher decision, false accepts
  (`review_sample` → `needs_practice`), unneeded teacher reviews (`uncertain_ayah` → `correct`),
  `needs_practice` by category, and `poor_audio` apart (with how many the model had accepted).
- **Consent limit**, as the script states: the rows are not filtered by consent (SEC-017), so they
  may be used only to evaluate the live model, never for training.
- The admin statistics (merged in #142, `GET /api/v1/admin/ai-stats`) show the same two counts:
  `teacherAgreement.reviewSample.missedErrorRate` (false accepts: `needs_practice` over `correct`
  plus `needs_practice`, `poor_audio` left out) and `teacherAgreement.uncertainAyat.correct`
  (unneeded reviews). Open notes are left out of both. Differences: they count only notes decided in
  the requested window (7 days by default, at most 90), give no rate below 5 judged notes, are not
  split by model version, and still count notes whose attempt was deleted (the export skips them as
  `no_saved_attempt`).

**It has not been run on real data, so this section has no numbers yet.** Whether any closed teacher
notes exist is not known. When it is run, its numbers give the false accepts and unneeded reviews in
the app; false rejects will still come only from the week 4 set (§2).

## 8. Facts that bear on a fine-tune decision

Stated as facts. The decision is Qussai's (AI-05).

- **The train split has 0 children** (W4 §1).
- **The test set must stay untouched.** It "was evaluated **once**, at the end, with the chosen
  model and threshold" (W4 §1), and "Changing a revision needs an evaluation run on the untouched
  test set (AI release rules)" (MR §1).
- **Dev is small:** 6 children ("dev 6 (3 / 2 / 1)"), 146 recordings analysed, and "Dev has only
  one child aged 6-8" (W4 §1, §3).
- **Two gaps do not close with the existing whisper-quran threshold rows:** uncertain is above its
  target over the whole range and no existing whisper-quran row reaches 0.30 (§3); the
  intermediate false accepts, which are pronunciation errors, are 0.20 at every whisper-quran
  threshold in the sweep (§3).
- **Test is easier than dev:** "the test children made far fewer stopping errors (5 and 15
  recordings of 272) than the dev children (11 and 35 of 146)" (W4 §3).
- **One teacher labelled everything,** with no second labeller (W4 §7).

## 9. Limitations and open questions

### Limitations

- No new run: every number is from week 4 or week 5 (§1).
- One teacher, 17 children, wide 95% ranges; many rates rest on fewer than 20 recordings (W4 §7).
- The targets are not approved; the B.8 starting targets are used (W4 §7).
- The word-check numbers are from one adult reciter, not children (W5 §3).
- No teacher decision from the app is in this report (§7).
- The unneeded `uncertain` rate on correct readings is not reported in any file on `main` (§5).

### Open questions

| #   | Question                                                                                                                  | Who             | Source           |
| --- | ------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------- |
| 1   | Is about 0.42 uncertain acceptable for the pilot? (the target numbers, B.8)                                               | Mohammad        | W4 §9 question 1 |
| 2   | Pronunciation errors whisper-quran misses (0.20-0.30): use muaalem's findings for them again                              | Qussai          | W4 §9 question 4 |
| 3   | For AI-05: which children could a train split come from, given that test stays untouched and dev has one child aged 6-8?  | Qussai          | §8               |
| 4   | For AI-05: should the week 7 re-check add children, above all aged 6-8, and a second teacher on part of the set?          | Ismail + Qussai | W4 §9 question 2 |
| 5   | Can the saved outputs report `uncertain` split by the teacher's label, to measure unneeded reviews on the week 4 dev set? | Qussai          | §5               |
| 6   | When may a word be called `error`: after the children's word set (false errors measured by age band)                      | Qussai + Ismail | W5 §8 question 2 |
| 7   | Run the AI-08 export on the pilot database once teachers have decided notes, and add its numbers to the week 7 report     | Ismail          | §7               |
