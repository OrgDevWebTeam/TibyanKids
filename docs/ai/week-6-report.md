# AI week 6: the fine-tune decision, the AI statistics and age-aware tasks

- Owner: Qussai (AI 1). Measured: 2026-12-08, on the GPU machine (RTX 3080, 12 GB).
- Week 6 items: AI-05 (fine-tune decision, or better rules and threshold), AI-06 (AI statistics for
  the admin page), age-aware task logic.
- Decides: AI-05. Updates [ADR-0011](../adr/0011-recitation-whisper-quran-threshold-095.md) and
  [ADR-0008](../adr/0008-rule-based-mission-selection.md).
- Uses: [the week 4 evaluation](week-4-evaluation.md) (W4) and Ismail's
  [week 6 evaluation report](week-6-evaluation-report.md) (AI-07).
- Code: `services/ai/app/policy.py` (`check_pronunciation`), `app/pipeline.py`,
  `app/saved_outputs.py`; `apps/api/src/features/tasks/services/planDay.js`.

Numbers only. The recordings, labels and run files stay in `datasets/tibyan-eval/` on the GPU
machine (ignored by git). The same frozen week 4 dataset was used: every rule was tried on dev, and
test was evaluated **once**, with the chosen rule.

## 1. The items

| Item                     | State                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| AI-05 fine-tune decision | Decided (§2): no fine-tune; one new rule, muaalem's pronunciation check (§4); numbers on dev and test (§5) |
| AI-06 AI statistics      | Done: the format `docs/contracts/ai-stats.md` (#139), Maya's endpoint `GET /api/v1/admin/ai-stats` (#142)  |
| Age-aware task logic     | Done: the size of the day by age band (§7)                                                                 |

## 2. Decisions taken this week (all by Qussai)

1. **No fine-tune now.** The train split has 0 children (W4 §1), the test set is never used for
   training, and dev has 6 children. A fine-tune needs new recordings with consent for model use
   (SEC-017), above all from children aged 6-8.
2. **whisper-quran stays the main model, at 0.95.** No threshold, floor or confidence rule tried on
   dev lowered the teacher's work without stopping more correct children or letting more errors
   through (§3).
3. **New rule (policy v1): muaalem checks pronunciation.** At intermediate and advanced, an ayah
   whisper-quran accepted becomes `uncertain` when quran-muaalem finds an approved pronunciation
   error at or above the threshold (0.95). The child is never stopped by muaalem: the teacher
   checks. Beginner does not change (§4).
4. **Ask Mohammad for "recite again before the teacher"** (M1 in Ismail's handoff): an `uncertain`
   ayah is recited once more before it goes to the teacher. It cannot be measured on this dataset
   (one recording per ayah), so it would be measured in the pilot with the AI-06 statistics.
5. **The AI statistics format** (AI-06): computed by the API on request, a window of UTC days
   (default 7, at most 90), split by level, age band and model version, and rates hidden for
   groups under 5 attempts.
6. **The day's size by age band** (§7), proposed values to confirm with Mohammad and Ola.

## 3. AI-05: what makes an ayah uncertain (dev)

whisper-quran at 0.95, the 146 dev recordings analysed (as W4 §3: the gate passed them and the
teacher did not mark `poor_audio`).

- **Every uncertain ayah comes from whisper-quran:** a word it heard as a different word or as
  missing, with a confidence under 0.95. 62 of 146 ayat (a different word in 60, a missing word in
  26). No runaway and no other code.
- **Most of them were read correctly.** The teacher found no stopping error in:

  | Level        | Uncertain ayat with no stopping error | 95% range   |
  | ------------ | ------------------------------------- | ----------- |
  | Beginner     | 54 of 62 (0.87)                       | 0.766-0.933 |
  | Intermediate | 40 of 62 (0.65)                       | 0.521-0.753 |

  By age band, at beginner: 6-8 21 of 22, 9-11 21 of 21, 12-14 12 of 19. This is the number the
  AI-07 report could not find on `main` (its §5 and open question 5).

- **muaalem does not tell them apart.** It flagged one of the same words in 50 of the 62: in 18 of
  the 22 with a stopping error at intermediate, and in 32 of the 40 without.

### Rules tried on dev

| Rule (whisper-quran at 0.95)                          | Uncertain | False reject beg. / int. | Memorization errors let through | Against it                           |
| ----------------------------------------------------- | --------- | ------------------------ | ------------------------------- | ------------------------------------ |
| Today                                                 | 0.42      | 0.059 / 0.045            | 0 of 11                         | -                                    |
| Other thresholds 0.50-0.99 (W4 §3)                    | 0.31-0.45 | 0.018-0.170              | 0 of 11                         | Fewer uncertain = more false rejects |
| Ignore whisper findings under 0.5                     | 0.36      | 0.067 / 0.054            | 0 of 11                         | More false rejects                   |
| Ignore whisper findings under 0.6                     | 0.30      | 0.082 / 0.072            | 1 of 11                         | Lets a memorization error through    |
| Ignore findings of confidence 0 (nothing heard)       | 0.42      | 0.059 / 0.045            | 0 of 11                         | No such finding on dev: no change    |
| **muaalem pronunciation ≥ 0.95 → uncertain (chosen)** | 0.47 int. | 0.059 / 0.045            | 0 of 11                         | 6 more ayat to the teacher (§4)      |

Ignoring low-confidence findings does not work because a low-confidence finding is not noise: the
teacher found a stopping error in 3 of the 16 uncertain ayat whose weakest finding was under 0.5.

## 4. AI-05: the chosen rule

whisper-quran writes down words, so it catches a wrong vowel or letter only when it changes the
word (W4 §3, ADR-0011). quran-muaalem listens to sounds. Since OD-02 its findings were only logged.

`check_pronunciation()` in `app/policy.py` runs after `decide()`:

- only when whisper-quran's decision is `accepted`;
- only for muaalem findings of the pronunciation category, at or above the threshold, that stop
  the child at this level (`stops_child`: never at beginner, never a `NOT_YET_APPROVED` code);
- the ayah becomes `uncertain`, with whisper's and muaalem's findings in word order, all with the
  teacher-review message. Never `error`: muaalem's madd findings were all wrong in week 4 (W4 §5).

On dev at intermediate, `error` instead of `uncertain` caught the same errors but stopped 2 more
correct children (false reject 0.045 → 0.063), so `uncertain` was chosen.

If muaalem is switched off or crashes, it has no findings and whisper-quran decides alone, as
before. The result's `model` stays `whisper-quran`; `modelVersion` already names both models.

## 5. AI-05: dev and test with the rule

Intermediate (advanced gives the same numbers: no lesson targets a tajweed rule). Beginner does not
change: dev 0.059 / 0.0 / 0.42, test 0.0075 / 0.0 / 0.28 (false reject / false accept / uncertain).

| Intermediate                | Dev before | Dev with the rule                 | Test before | Test with the rule (one run)      |
| --------------------------- | ---------- | --------------------------------- | ----------- | --------------------------------- |
| False reject                | 5 of 111   | 5 of 111 (same)                   | 1 of 257    | 1 of 257 (same)                   |
| False accept                | 7 of 35    | **3 of 35**, 0.086, 0.030-0.224   | 3 of 15     | **0 of 15**, 0.0, 0.0-0.204       |
| False accept, pronunciation | 7 of 28    | **3 of 28**, 0.107, 0.037-0.272   | 3 of 10     | **0 of 10**, 0.0, 0.0-0.278       |
| False accept, memorization  | 0 of 11    | 0 of 11                           | 0 of 5      | 0 of 5                            |
| Uncertain                   | 62 of 146  | **68 of 146**, 0.466, 0.387-0.547 | 77 of 272   | **91 of 272**, 0.335, 0.281-0.393 |

Uncertain at intermediate, by age band:

| Split | 6-8         | 9-11        | 12-14       |
| ----- | ----------- | ----------- | ----------- |
| Dev   | 0.92 (same) | 0.42 → 0.46 | 0.26 → 0.32 |
| Test  | 0.53 → 0.58 | 0.23 → 0.32 | 0.17 → 0.20 |

- **Errors let through at intermediate fall by more than half on dev and to none on test,** with
  no correct child stopped more often.
- **The cost is teacher work:** on test, about one more ayah in 20 goes to the teacher at
  intermediate. The B.8 uncertain target (≤ 0.30, not approved) was met on test before and is now
  inside the range (0.281-0.393), so it can no longer be said to be met.
- The ranges stay wide (few children, one teacher, W4 §7).

Run files: `datasets/tibyan-eval/runs/2026-12-08-174837-dev.json` and
`2026-12-08-175348-test.json`, policy `v1`, threshold 0.95, dataset frozen (hashes match).

## 6. AI-06: the AI statistics

- **Format** (#139): `docs/contracts/ai-stats.md` and `aiStatsSchema` in `@tibyan/contracts`, with
  a consistent example for the admin screen (FE-14).
- **Endpoint** (#142, Maya): `GET /api/v1/admin/ai-stats`, platform admin only, checked against the
  schema before it is sent; a wrong response is a 500, not the admin's mistake.
- **Live numbers for this decision:** `teacherAgreement.reviewSample.missedErrorRate` (errors the
  model let through, from the review sample) and `teacherAgreement.uncertainAyat.correct` (ayat
  sent to the teacher for nothing). With `byModel` split by model version, the pilot shows whether
  policy v1 behaves as on dev.
- #143 (Mousa) had a second implementation of the same endpoint; he was asked to drop it.

## 7. Age-aware task logic

Rules only, as in ADR-0008: no model and no generated text for children.

- **Already age-aware before this week:** a Family Loop task is given only to its own age band,
  and only up to the band's length (10, 15 or 20 minutes, `selectTask.js`); the next Arabic lesson
  is of the child's age band (`dailyPlans.js`).
- **New: the size of the day.** `planDay()` keeps at most 2 items for 6-8, 3 for 9-11 and 4 for
  12-14, in the order of its rules, so the most important items stay (resume a lesson, review
  mistakes, the next ayah, the next Arabic lesson). Planner rules version 2. ADR-0008 §2.1.
- 🔶 The values are proposed, to confirm with Mohammad and Ola (ADR-0008 §5, question 2).

## 8. Checks

- `pytest` in `services/ai`: 376 passed (365 before; 11 new tests for the rule).
- The real service over HTTP, the 25 reference recordings at the 3 levels, `main` against this
  branch with `processingMs` removed: identical (75 of 75 `accepted`). The adult reference reciter
  has no pronunciation error muaalem is sure of, so this check shows nothing else changed.
- `scripts/evaluate.py` on dev and on test (§5).
- The planner tests (`tests/features/tasks/plan-day.test.js`: the day's size by age band, an unknown band
  refused) and the API test suite.

## 9. Not done, and open questions

| #   | Question                                                                                                   | Who             | Needed by        |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------- | ---------------- |
| 1   | Is about 0.47 uncertain at intermediate (dev) acceptable? (the B.8 targets are still not approved)         | Mohammad        | Before the pilot |
| 2   | Approve "recite again before the teacher" (M1)                                                             | Mohammad        | Week 7           |
| 3   | Consent for model use (SEC-017) in `ConsentRecord`, so pilot recordings can become a train split           | Mohammad, Ahmad | Week 7           |
| 4   | More children aged 6-8 and a second teacher for the week 7 re-check (W4 §9 question 2)                     | Ismail + Qussai | Week 7           |
| 5   | Check policy v1 on the pilot with the AI-06 numbers (`missedErrorRate`, `uncertainAyat.correct`, by model) | Qussai          | Week 8           |
| 6   | The day's size by age band (2 / 3 / 4 items), and accepting ADR-0008                                       | Mohammad, Ola   | Week 7           |
