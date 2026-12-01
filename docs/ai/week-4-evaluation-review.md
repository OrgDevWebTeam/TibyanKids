# AI week 4 evaluation: review by AI 2

- **Reviewer:** Ismail (AI 2). Version v0.3, 2026-12-01: the scope of the GPU-machine verification
  stated precisely; the exact week 4 figures for item 11 and question 1. v0.2 was 2026-11-29; v0.1
  was 2026-11-29 (review notes before the GPU-machine verification).
- **Reviews:** [the week 4 evaluation](week-4-evaluation.md) and
  [ADR-0011](../adr/0011-recitation-whisper-quran-threshold-095.md) (OD-02).
- **Why:** the Roadmap v3.0 (AI scope) gives Ismail the evaluation and the threshold (§3, "Ismail
  owns timings, evaluation and the threshold") and, for week 4, "evaluation report per error category
  and per age band; threshold proposal from the numbers" (§2). The report names Qussai as owner and
  says the decisions were all his, so this review is the AI 2 part.
- **Status: the review is completed, and the GPU-machine verification of items 1, 2 and 14 is
  completed** according to Ismail's records (confirmed by Ismail, 2026-11-29). The findings in §1
  come from the code and the documents. The supporting results of the verification are outside the
  repository, so no result from it is written here. The consent ids and the label counts are not
  included in items 1, 2 and 14; they are not shown as verified here and stay open.
- **Not in this document:** Ismail's sign-off (§3), and the follow-ups in §1 and §2, which are
  separate actions after the review.

## 1. What was checked and what was found

| #   | Item                          | Checked in                                                                               | Finding                                                                                                                                                                                                                                                         | Needed                                                                                  |
| --- | ----------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Dataset layout and freezing   | `services/ai/scripts/prepare_dataset.py`                                                 | Follows the dataset doc B.4 to B.7: labels are checked row by row, the split is by child with the same share of every age band, and freezing stores the SHA-256 of `recordings.jsonl` and `labels.jsonl`                                                        | Verified on the GPU machine (completed); the result is in Ismail's verification records |
| 2   | Age bands                     | `prepare_dataset.py` (`check_speakers`); `speakers_2.csv` copies outside the GPU machine | The script refuses any band other than `6-8`, `9-11`, `12-14`. The copies outside the GPU machine do not hold those values (Excel turned them into dates, or they use `_`), but their counts are the report's 4 / 5 / 8                                         | Verified on the GPU machine (completed); the result is in Ismail's verification records |
| 3   | Labels                        | Report §1 and §7                                                                         | One teacher, one round. The dataset doc asks for two teachers and a reviewer (B.6), so no agreement (kappa) could be measured                                                                                                                                   | A second teacher on part of the set before week 7 (report §9, question 2)               |
| 4   | Threshold sweep method        | `services/ai/scripts/sweep_threshold.py`, `services/ai/app/saved_outputs.py`             | Sound: every threshold is decided again from the same saved findings, on dev only                                                                                                                                                                               | —                                                                                       |
| 5   | Sweep range                   | `sweep_threshold.py` (default `--to 0.95`), ADR-0011 "How to measure again"              | The report sweeps 0.50 to 0.99, but the default stops at 0.95 and the command in the ADR has no `--to 0.99`, so running it again does not give the 0.99 row                                                                                                     | Add `--to 0.99` to the ADR command                                                      |
| 6   | 95% ranges (report §3)        | `services/ai/`                                                                           | No code in the repository computes the Wilson intervals, so the table cannot be made again from the run files                                                                                                                                                   | The script or the method, with the report                                               |
| 7   | Error codes word by word (§5) | `services/ai/app/evaluation.py`                                                          | No function counts findings per code and per word against the teacher; the §5 table cannot be made again either                                                                                                                                                 | The same                                                                                |
| 8   | Gate change 15 → 10 dB        | Report §4                                                                                | The table that justifies it is over all 425 recordings, the 11 test children included, and was seen before the one test run. The dataset doc says nothing in the test set is used for tuning (B.7)                                                              | Record it as a deviation, or justify 10 dB on dev alone                                 |
| 9   | Speech ratio floor            | Report §4                                                                                | Also measured on all 425; nothing was changed, so no tuning came from test                                                                                                                                                                                      | —                                                                                       |
| 10  | Uncertain rate                | Report §3                                                                                | 0.42 on dev against the 0.30 starting target; 0.92 for the one dev child aged 6-8 and 0.53 on test for that band. The youngest children's ayat go to the teacher most of the time                                                                               | Mohammad's targets (report §9, question 1)                                              |
| 11  | Pronunciation errors passed   | ADR-0011 "Consequences"                                                                  | At intermediate, recordings with a pronunciation error were accepted by the system in 0.25 of cases on dev (7 of 28) and 0.30 on test (3 of 10) (week 4 §3; ADR-0011 sums this up as 0.20-0.30): a real vowel or letter mistake can end in an `accepted` result | Ismail's position (below); week 6 (report §9, question 4)                               |
| 12  | Madd and ghunna               | Report §5, `services/ai/app/policy.py` (`NOT_YET_APPROVED`), taxonomy §1.4               | `ERR_TAJ_MADD_SHORT` is now a reminder only; the taxonomy already says so (rule 4 in §1.4). Ghunna is common in the labels but no model produces it                                                                                                             | A larger labelled set (report §9, question 5)                                           |
| 13  | Teacher's `poor_audio`        | Report §4 and §9, question 3                                                             | The gate and the teacher never agreed on the 6 recordings; what the teacher heard is not described                                                                                                                                                              | Ismail, with the teacher (week 5)                                                       |
| 14  | Checks in the report (§8)     | —                                                                                        | The report states `pytest` (302 passed) and the HTTP check. They were part of the GPU-machine verification (completed); its result is in Ismail's verification records, not in this repository                                                                  | —                                                                                       |

## 2. Follow-up questions after the review

The review raised these questions. Their answers are not recorded in this repository; if they are
in Ismail's records, they are not repeated here.

1. Is the false accept on pronunciation at intermediate (0.25 on dev, 7 of 28; 0.30 on test, 3 of 10) acceptable until week 6, given that such a reading ends in an `accepted` result?
2. Is about 4 ayat in 10 for the teacher (and most ayat of the 6-8 children) acceptable for the
   pilot, or is a threshold below 0.95 preferred? Mohammad decides the targets either way.
3. Is the gate change (item 8) accepted as it is, or redone on dev?
4. Which of items 5 to 7 must be fixed before the report is final?

## 3. Status and sign-off

- [x] Review of the week 4 evaluation and ADR-0011 completed (confirmed by Ismail, 2026-11-29)
- [x] GPU-machine verification completed, items 1, 2 and 14, according to Ismail's records
      (confirmed by Ismail, 2026-11-29; results outside the repository)
- [ ] Consent ids and label counts checked (not included in items 1, 2 and 14; open)
- [ ] Follow-ups of items 5 to 8 recorded in this repository
- [ ] Answers to questions 1 to 4 recorded in this repository
- [ ] Sign-off by Ismail: to be added by Ismail
