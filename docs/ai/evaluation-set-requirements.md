# Evaluation set requirements: Qur'an recitation

- **Owner:** Ismail (AI 2: evaluation methodology, dataset acceptance criteria, annotation and
  coverage requirements, interpretation of results). Version v0.2, 2026-12-01: the GPU-machine
  verification of week 4 review items 1, 2 and 14 is recorded as completed per Ismail's records
  (SP-1, §G, §H); consent and label counts stay open. v0.1 was 2026-12-01.
- **Status:** 🔶 requirements draft for review. It defines what makes the evaluation set and its
  results acceptable. It does not say the current set is ready or approved, and it changes no code,
  data, contract, CRS, Architecture or ADR.
- **Labels:** **Verified** = checked by reading the code on `test/week5-policy-and-mapping`
  (`e7ed797`). **Reported** = stated in `docs/ai/week-4-evaluation.md` or another document, not
  re-checked against the data (the data is on the GPU machine only). **Proposed** 🔶 = a
  requirement or value waiting for review or approval. **OPEN** = a decision or definition is still
  missing.
- **Based on:** `docs/ai/audio-io-and-eval-dataset.md` (Part B, open items),
  `docs/ai/teacher_annotation_guide.md`, `docs/ai/week-4-evaluation.md`,
  `docs/ai/week-4-evaluation-review.md`, `docs/ai/week-5-recitation-evaluation.md`,
  `docs/ai/evaluation-audio-specification.md`; code read to check claims:
  `services/ai/scripts/prepare_dataset.py`, `services/ai/scripts/run_models.py`,
  `services/ai/scripts/evaluate.py`, `services/ai/scripts/sweep_threshold.py`,
  `services/ai/app/evaluation.py`, `services/ai/app/saved_outputs.py`. No audio was accessed.

## A. Purpose and scope

The evaluation set is how the team decides whether a model, a threshold or a rule is good enough
to put in front of children. Its numbers can support a product decision only if:

- the recordings represent the children and the recording conditions of the app;
- the labels are correct and their reliability is known;
- no child in the test set influenced the choices being tested (no leakage);
- the metrics are defined before the results are seen, and the targets are approved;
- the run can be repeated and traced to exact data, code and model versions.

When one of these fails, the numbers can still be useful, but only for the bounded claims of §G.

This document covers the Qur'an recitation evaluation set (dataset doc Part B). It defines
requirements and acceptance criteria. Model implementation, the AI service and the evaluation
tooling belong to Qussai (§I). The audio requirements of each recording are in
`docs/ai/evaluation-audio-specification.md` and are not repeated here.

## B. Dataset composition and coverage

### B.1 Targets and the current set

| Item          | Original planned target (dataset doc B.2)                      | Current set (Reported, week 4 §1)                                                                  |
| ------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Speakers      | 30 non-native Arabic speakers aged 6-14                        | 17 children                                                                                        |
| Age bands     | About 10 per band (6-8, 9-11, 12-14)                           | 6-8: 4, 9-11: 5, 12-14: 8                                                                          |
| Ayat          | All 25 ayat of the 5 surahs, from every child                  | 25 ayat each                                                                                       |
| Recordings    | 750 (30 × 25)                                                  | 425                                                                                                |
| Labels        | Every word by 2 teachers independently                         | One teacher (`TCH_01`), 1,649 words                                                                |
| Seeded adults | Adult recordings with deliberate errors, reported separately   | None reported                                                                                      |
| Conditions    | The app's browser recording path, at home, family's own device | Unknown: no browser recording code exists, and the files' origin is not documented (audio spec §6) |
| Device        | `phone`, `tablet` or `laptop` per recording (B.5)              | No device data (week 4 §7)                                                                         |

### B.2 Requirements

| #    | Requirement                                                                                               | Status                                                                                                                             |
| ---- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| CO-1 | Every age band (6-8, 9-11, 12-14) is present in every split used for a decision                           | 🔶 Proposed. Reported today: every band is in dev and test (week 4 §1)                                                             |
| CO-2 | Every one of the 25 ayat is recorded by every child, or the missing ones are listed                       | 🔶 Proposed. Verified: `prepare_dataset.py layout` only prints a note for a speaker without all 25 ayat; it does not refuse        |
| CO-3 | Recording source and device are known for every recording, so results can be reported by them             | 🔶 Proposed (audio spec §4)                                                                                                        |
| CO-4 | Groups below the minimum size are named in the report, and no rate is reported for them without its count | 🔶 Proposed                                                                                                                        |
| CO-5 | Seeded adult recordings, if used, are reported separately and never mixed into the decision numbers       | Required by B.2. Verified: `summarize()` reports `child` and `seeded_adult` apart                                                  |
| CO-6 | Minimum set for a **limited** evaluation (§G): number of children, per band, per split                    | **OPEN**: no number is approved                                                                                                    |
| CO-7 | Minimum set for a **broad**, generalizable evaluation                                                     | **OPEN**. The planned target (30 children, about 10 per band) is the only documented figure; it is a plan, not an approved minimum |

The current set is smaller than planned, and its 6-8 band has 4 children, one of them in dev
(Reported). Rates for that band rest on very few recordings (week 4 §3).

## C. Speaker-independent splitting and leakage prevention

### C.1 Splits and their purpose

| Split | Purpose                                                                                                 | Current (Reported, B.7 and week 4 §1)                          |
| ----- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Train | Training or fine-tuning only, and only with consent that covers it and an approved fine-tuning decision | 0 speakers, 0 recordings                                       |
| Dev   | Tuning: thresholds, gate values, rules, model choice                                                    | 6 speakers, 150 recordings (age 12-14 / 9-11 / 6-8: 3 / 2 / 1) |
| Test  | One confirmation run per decision, after tuning; never used for tuning                                  | 11 speakers, 275 recordings (5 / 3 / 3)                        |

The week 4 report analysed 146 dev and 272 test recordings: the others were rejected by the gate or
marked `poor_audio` by the teacher (Reported, week 4 §3). The dataset was frozen on 2026-11-24
(Reported).

### C.2 Requirements

| #    | Requirement                                                                               | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SP-1 | No speaker appears in more than one split                                                 | Verified in the tooling: `assign_splits()` assigns whole speakers. Not verifiable from the repository (no `splits.json` here); week 4 review item 1 (dataset layout and freezing) is completed on the GPU machine per Ismail's records, with results outside the repository                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| SP-2 | The split is decided before labelling and frozen before any test run                      | Partly enforced (Verified). `split` refuses when `splits.json` already exists, so an existing split cannot be changed; it does not check for labels, and `import-labels` runs with or without a split, so "before labelling" is a procedure (B.7), not enforced. `freeze` needs `splits.json` and `labels.jsonl`, runs once, and refuses only while a test recording has no label at all (one labelled word is enough; dev recordings may stay unlabelled); after it, `import-labels` refuses. A test evaluation (`evaluate.py --split test`, through `saved_outputs.load_split()`) is refused unless the frozen hashes match; `run_models.py` runs the models on every recording, test included, with no split or freeze check |
| SP-3 | The hashes in `splits.json` match `recordings.jsonl` and `labels.jsonl` at every test run | Verified in the tooling (`check_frozen()`). The hashes cover those two files only, **not the audio files**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| SP-4 | The audio files are fixed too: each original's SHA-256 is recorded and checked            | 🔶 Proposed (audio spec §4, AC-2). Not in the tooling today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| SP-5 | No duplicate or derived version of a recording sits in another split, or in the set twice | 🔶 Proposed. Not checked by the tooling: ids come from file names, so the same audio under two names, or a converted copy, would not be detected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| SP-6 | Nothing measured on test changes a tuned value                                            | 🔶 Proposed. Reported deviation: the gate change to 10 dB was justified on all 425 recordings, test included (week 4 §4; review notes item 8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| SP-7 | Every result says which split it comes from; test is run once per decision                | Reported for week 4 (§1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### C.3 Limitation of a set with no training speakers

The two uses of a set must be kept apart:

- **Training or fine-tuning on this set: not supported.** The train split has 0 speakers, so no
  model can be trained or fine-tuned on these recordings, and the set supports no claim about what
  such training would achieve. A week 6 fine-tune would need new recordings (B.7).
- **Evaluating an already-trained model on the test split: possible.** An empty train split does not
  prevent it. Results on the test children are valid evaluation evidence provided no speaker is in
  two splits (SP-1) and the test split stays out of every tuning decision (SP-2, SP-6, SP-7);
  thresholds and rules are tuned on dev. **That the test speakers are unseen by a model is not
  shown by where the recordings are stored.** It needs confirmation that their recordings were not
  used to train, fine-tune or develop that model (OPEN for the current models: to be confirmed by
  Qussai).
- **What the tooling does (Verified).** `run_models.py` runs the gate and both models on every
  recording, test included, without reading the split or checking the freeze.
  `evaluate.py --split test` refuses to run unless `recordings.jsonl` and `labels.jsonl` match the
  hashes frozen in `splits.json`. Nothing in the code limits the number of test evaluations: each run writes a new
  run file, so "test once per decision" (SP-7) is a procedure, not enforced.

Results on the test children speak for this set's children, ayat and recording conditions; how far
they extend to other children depends on the set's size and coverage (§B, §G), not on the empty
train split.

## D. Annotation quality and reliability

### D.1 What is annotated

- **Unit:** one word of one recording (guide §2; B.6).
- **Fields** (B.6): `recordingId`, `wordIndex` (1 = first word), `annotatorId`, `round`
  (1 = independent, 2 = reviewer's decision), `teacherDecision` (`correct`, `needs_practice`,
  `poor_audio`), `errorCodes` (codes from the contract; empty when correct), `notes` (short, never
  names).
- **Codes:** the taxonomy of `docs/ai/tajweed_taxonomy_and_feedback.md`; the priority when a word has
  several errors is memorization → pronunciation → tajweed (guide §2). This document does not add or
  change any label or code.
- **Tolerance for children** (guide §3): accepted, not accepted, and repeats. Two of its rules are
  🔶 (the shortened-madd example; repeats and restarts) and wait for the religious reviewer and
  Mohammad (guide §8).
- **Gold label** (B.6): the two round-1 labels when they agree, otherwise the round-2 label.
  Verified: `gold_labels()` does this, and leaves out a recording whose disagreement has no round 2.

### D.2 Requirements

| #    | Requirement                                                                                                                                     | Status                                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| AN-1 | Labels use only the taxonomy codes, with `errorCodes` empty for `correct` and `poor_audio`                                                      | Verified in the tooling: `import-labels` refuses other values and combinations  |
| AN-2 | Two teachers label each recording independently, neither seeing the other's labels                                                              | 🔶 Proposed by the guide (§5) and B.2; **not met** in week 4 (one teacher, B.6) |
| AN-3 | Disagreements go to a supervising reviewer: `correct` vs `needs_practice`, different codes, or `poor_audio` vs any other judgement (guide §5)   | 🔶 Proposed. **OPEN:** who the reviewer is (guide §8.4; O-04, OD-07)            |
| AN-4 | Agreement is measured with Cohen's kappa, per error category and per age band (guide §5)                                                        | 🔶 Proposed method. Kappa is not computed by any code in the repository         |
| AN-5 | The agreement level that must be reached                                                                                                        | **OPEN.** The guide proposes 0.6; **not approved** (guide §8.3)                 |
| AN-6 | A word that cannot be judged is labelled `poor_audio`; a case that needs a qualified teacher's or religious reviewer's view goes to that review | 🔶 Proposed. Today `poor_audio` is the only outlet, and no reviewer is named    |
| AN-7 | The annotation procedure and tools actually used are documented in the repository (procedure only, no data)                                     | 🔶 Proposed. The fill-in procedure used for week 4 is not in the repository     |
| AN-8 | A report states the number of annotators and the agreement, or states that agreement was not measured                                           | 🔶 Proposed. Week 4 states it (§7)                                              |

## E. Evaluation metrics

### E.1 The metrics

Definitions as in dataset doc B.8 and `services/ai/app/evaluation.py`. A rate is per **analysed
recording**: one that passed the gate and that the teacher did not mark `poor_audio` (Verified:
`summarize()`). Every decision is made at the three levels.

| Metric                               | Definition                                                                                                    | Measures                                        | Required breakdowns (B.8)            | Calculation                                                                                           | Threshold               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| False reject rate                    | Of the recordings with no gold stopping error, the share the model calls `error`                              | A child stopped for a correct reading           | Overall, category, age band, level   | Verified (`decision_metrics`), overall and by age band, per level                                     | 🔶 ≤ 5%, not approved   |
| False accept rate                    | Of the recordings with a gold stopping error, the share the model calls `accepted`                            | A real mistake passing                          | Same                                 | Verified, overall and by age band; by category in `false_accepts_by_category`                         | —                       |
| False accept, memorization           | The false accept rate on recordings whose gold stopping error is a memorization error                         | A missed skipped or wrong word                  | Same                                 | Verified (by-category result; column in `sweep_threshold.py`)                                         | 🔶 ≤ 15%, not approved  |
| Word location accuracy               | When gold and model both say `error`, the share where the model's first stopping word is a gold stopping word | Whether the replayed word is right              | Same                                 | Verified                                                                                              | —                       |
| Uncertain rate                       | The share of analysed recordings the model calls `uncertain`                                                  | Teacher workload                                | Same                                 | Verified                                                                                              | 🔶 ≤ 30%, not approved  |
| Quality gate precision and recall    | The gate's rejections against gold `poor_audio`; duration-guard and format rejections counted apart           | Re-records asked for nothing; noise analysed    | Overall (B.8); per age band **OPEN** | Verified (`gate_metrics`: precision, recall, rejected good, missed poor, guard rejections)            | —                       |
| Quality-gate rejection rate          | **OPEN**: not defined in B.8 (only the count of good recordings rejected exists)                              | How often a child is asked to record again      | OPEN                                 | Not as a rate                                                                                         | —                       |
| Latency                              | p50 and p95 seconds per ayah, per model and in total                                                          | Speed (NFR-PERF-003)                            | Per model                            | Verified (`latency`)                                                                                  | **OPEN**: no target set |
| Per-error-code, word-level detection | **OPEN**: not defined in B.8                                                                                  | Which codes the models detect on the right word | Per code                             | Not implemented. The week 4 §5 table was produced outside the repository's code                       | —                       |
| Performance by device or source      | The metrics above by `device` and by capture source                                                           | Whether results hold across devices             | Required by CO-3 🔶                  | `child` vs `seeded_adult`: Verified. Device and capture source: not implemented (and no device data)  | —                       |
| Confidence calibration               | **OPEN**: not part of the current evaluation design                                                           | Whether confidences mean what they say          | OPEN                                 | Not supported: only findings' confidences are saved, not those of matched words (week 5 doc §4.2, C1) | —                       |
| Uncertainty of a rate                | A 95% range for each rate                                                                                     | How far a rate can be trusted                   | With every rate                      | Reported in week 4 §3 (Wilson score); **not computed by code** in the repository                      | —                       |

### E.2 Inconsistencies found in the documentation (not resolved here)

| #   | Where                                                              | Inconsistency                                                                                                                                              |
| --- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I-1 | Dataset doc B.8, "How the quality gate is measured"                | Says the gate values come from the request log, joined by `attemptId`. `evaluate.py` reads them from the saved outputs of `run_models.py` (Verified)       |
| I-2 | Dataset doc B.9 and `sweep_threshold.py` vs week 4 §3 and ADR-0011 | B.9 and the script default sweep 0.50 to 0.95; the week 4 report shows results up to 0.99, and the ADR's command has no `--to 0.99`                        |
| I-3 | Dataset doc B.8 vs `evaluation.py`                                 | B.8: every number by error category, age band and level. The code breaks down by category only the false accept rate, and gate and latency not by age band |
| I-4 | Week 4 §3 and §5                                                   | The 95% ranges and the per-code word table are reported but not computed by code in the repository                                                         |
| I-5 | Dataset doc B.8 targets                                            | They do not say at which level, or over which split, the false reject and uncertain targets apply; the sweep checks them on each level row                 |
| I-6 | Dataset doc B.2 vs the code                                        | B.2 asks for the app's browser recording path; no browser recording code exists, and `prepare_dataset.py` takes only WAV files (audio spec §6)             |
| I-7 | Dataset doc B.4 and B.5 vs `prepare_dataset.py`                    | B.4: original upload with any extension; B.5 example `mimeType: audio/webm`. The tool takes `.wav` only and writes `audio/wav` (Verified)                  |
| I-8 | Guide §5                                                           | Kappa "after the first batch (the first 250 recordings)", in a process with two teachers that did not run in week 4                                        |
| I-9 | Dataset doc B.8, latency                                           | Names an NFR-PERF-003 target "(week 4)"; no target value is set anywhere                                                                                   |

## F. Acceptance thresholds and approval

### F.1 Documented thresholds

| Metric                      | Proposed threshold | Source             | Approved? |
| --------------------------- | ------------------ | ------------------ | --------- |
| False reject rate           | ≤ 5%               | Dataset doc B.8 🔶 | **No**    |
| False accept, memorization  | ≤ 15%              | Dataset doc B.8 🔶 | **No**    |
| Uncertain rate              | ≤ 30%              | Dataset doc B.8 🔶 | **No**    |
| Annotator agreement (kappa) | 0.6                | Guide §5 🔶        | **No**    |

These are starting targets for discussion (B.8; open item 4, Mohammad). Week 4 used them as
starting targets (week 4 §1, §7). This document does not approve or change them.

### F.2 Approval process 🔶

1. **Ismail** writes the proposal: each target with its exact definition (metric, level, split,
   denominator), the evidence behind it, and its uncertainty range.
2. **Qussai** confirms that each target can be measured with the tooling, and on which data.
3. **Mohammad** approves, changes or rejects each target.
4. The decision is recorded in the repository (the dataset doc open items or an ADR), with the
   date and version. Until then a report compares results with the targets as "starting targets,
   not approved".
5. Targets are fixed **before** the test run they judge, and never changed after seeing test
   results.

## G. Dataset readiness levels 🔶

| Level                   | Conditions                                                                                                                                                                                 | Claims it permits                                                                                                        | Claims it does not permit                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **Not ready**           | Any of: consent not confirmed for every recording; split not by speaker or not frozen; labels missing for the test split; recording provenance unknown and not stated                      | None beyond "the pipeline runs"                                                                                          | Any rate presented as a model's performance                                                                 |
| **Limited evaluation**  | Consent confirmed; speaker-independent frozen split; complete labels; metrics defined before the run; every limitation stated (size, annotators, coverage, provenance, unapproved targets) | Comparing models, thresholds or rules **on this set**, with ranges and limitations stated; choosing provisional settings | Claims about all children, devices or the app's real recordings; product sign-off; any claim about training |
| **Approved evaluation** | All requirements of this document and the audio specification met; approved targets; agreement measured and above the approved level; approvals recorded                                   | Product decisions based on the numbers, within the scope of the set                                                      | Claims outside the set's scope (other surahs, ages, recording paths)                                        |

**The current set** cannot be an approved evaluation: targets and agreement are not approved, there
is one annotator, and the audio provenance is unknown. Whether it qualifies as a **limited
evaluation** depends on items still to be confirmed: consent for every recording and a stated
recording provenance. The dataset layout and freezing (week 4 review item 1) and the age bands
(item 2) are completed according to Ismail's records, with results outside the repository; the consent ids and the label
counts are not part of those items. Until the open items are confirmed, its level is **OPEN**.

## H. Current dataset assessment

| Requirement                 | Planned target                   | Current reported state                                              | Evidence or source                             | Status                     | Gap or next decision                                                                  |
| --------------------------- | -------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| Speakers                    | 30                               | 17                                                                  | Week 4 §1                                      | Reported                   | Minimum for each level (CO-6, CO-7)                                                   |
| Age bands                   | About 10 each                    | 4 / 5 / 8 (6-8 / 9-11 / 12-14)                                      | Week 4 §1                                      | Reported                   | More children aged 6-8 (week 4 §9, question 2)                                        |
| Recordings                  | 750                              | 425 (25 per child)                                                  | Week 4 §1; B.7                                 | Reported                   | Missing ayat would only be noted, not refused (CO-2)                                  |
| Consent per recording       | Separate model-use consent (B.3) | Not reported in week 4                                              | B.3                                            | Open / unknown             | Confirm on the GPU machine with Mohammad's records                                    |
| Audio provenance and format | App browser path (B.2)           | WAV files of unknown origin                                         | Audio spec §6; `prepare_dataset.py` (Verified) | Open / unknown             | Audio spec §8, items 3 and 4                                                          |
| Device and source metadata  | Per recording (B.5)              | No device data                                                      | Week 4 §7                                      | Reported                   | Add for new recordings (CO-3)                                                         |
| Annotators                  | 2 per recording, plus a reviewer | 1 (`TCH_01`), 1,649 words                                           | Week 4 §1; B.6                                 | Reported                   | Second teacher and reviewer (AN-2, AN-3)                                              |
| Agreement                   | Kappa ≥ 0.6 🔶                   | Not measured                                                        | Guide §5; week 4 §7                            | Proposed / not met         | Approve the level (AN-5)                                                              |
| Split                       | By speaker                       | Test 11 (275), dev 6 (150), train 0                                 | B.7; week 4 §1; `assign_splits()` (Verified)   | Reported; tooling Verified | Completed per Ismail's records (week 4 review item 1); results outside the repository |
| Frozen dataset              | Frozen before test               | Frozen 2026-11-24                                                   | Week 4 §1; `check_frozen()` (Verified)         | Reported; tooling Verified | Audio files are not covered by the hashes (SP-4)                                      |
| Leakage                     | None                             | Gate value justified on all 425                                     | Week 4 §4; review notes item 8                 | Reported deviation         | Record it, or re-justify on dev (SP-6)                                                |
| Seeded adult recordings     | Some, reported apart             | None reported                                                       | B.2; week 4                                    | Reported                   | Needed for rare tajweed errors (guide §7)                                             |
| Metric definitions          | B.8                              | Implemented except word-level per code, device, calibration, ranges | `evaluation.py` (Verified)                     | Partly verified            | E.1 open rows; I-1 to I-9                                                             |
| Thresholds                  | B.8 starting targets             | Not approved                                                        | B.8; open item 4                               | Proposed                   | §F.2                                                                                  |
| Reproducibility             | Run files with versions (B.9)    | Run files on the GPU machine; ranges and per-code table not in code | B.9; week 4 §3, §5                             | Partly verified            | Add the missing calculations (Qussai)                                                 |
| Readiness level             | Approved evaluation              | Not approved; limited evaluation at most                            | §G                                             | Open                       | Confirm consent and provenance                                                        |

## I. Responsibilities and approvals

| Person   | Owns here                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ismail   | This document: the methodology, the dataset and annotation acceptance criteria, coverage and validity conditions, the threshold proposals (§F.2), the review of each evaluation report against §J, the educational acceptance requirements.      |
| Qussai   | Model implementation and experiments, the AI service, the evaluation tooling (`prepare_dataset.py`, `run_models.py`, `evaluate.py`, `sweep_threshold.py`, `evaluation.py`), metric calculation, benchmarking, and the checks on the GPU machine. |
| Mohammad | Approval of thresholds and the agreement level, annotation approvals (annotators and reviewer), consent and retention, and other governance and product decisions.                                                                               |
| Mousa    | Backend owner. This document creates no backend task.                                                                                                                                                                                            |

**Needs Mohammad:** the three B.8 targets and the kappa level (§F); the minimum sets for each
readiness level (CO-6, CO-7); naming the second annotator and the reviewer (AN-2, AN-3); consent
confirmation, retention (OD-04) and the id-to-family list (B.3, open item 5); whether the current
recordings may be used as evaluation data (audio spec §8, item 4).

**Needs Qussai:** the missing calculations (per-code word-level metric, kappa, ranges, device and
source breakdowns); audio hashes and duplicate checks (SP-4, SP-5); the GPU-machine confirmation of
`splits.json`, hashes and counts; answering I-1, I-2 and I-5 for the tooling.

**Ismail:** the definitions marked OPEN in §E.1; the proposals of §F.2; the review of each report
with §J.

## J. Final acceptance checklist

Before accepting an evaluation report:

- [ ] **Consent and governance:** every recording has a confirmed model-use consent; the data stayed
      in the restricted folder; no child audio in Git, cloud drives, spreadsheets or AI tools.
- [ ] **Composition:** speakers, age bands, ayat and recordings are reported with counts; groups
      below the minimum are named (CO-1 to CO-4).
- [ ] **Audio specification:** the recordings meet `docs/ai/evaluation-audio-specification.md`
      (AC-1 to AC-10), or each exception is stated.
- [ ] **Metadata:** every required field is filled for every recording.
- [ ] **Annotation:** the number of annotators, the agreement (or "not measured") and the
      reviewer's role are stated; labels use only taxonomy codes (AN-1 to AN-8).
- [ ] **Splits:** by speaker, frozen before the test run, hashes match (SP-1 to SP-3).
- [ ] **Leakage:** no tuned value used test data; audio files fixed and free of duplicates
      (SP-4 to SP-6), or each deviation is stated.
- [ ] **Metrics:** each metric used is defined as in §E.1, with level, split and denominator.
- [ ] **Thresholds:** the report says whether each target is approved; unapproved targets are
      called starting targets.
- [ ] **Breakdowns:** results by level and age band, and by device and source where data exists;
      every rate with its count and range.
- [ ] **Reproducibility:** the run file records model versions, policy version, threshold, dataset
      hashes, split, date and FFmpeg build (B.9; audio spec AC-10).
- [ ] **Limitations and status:** the readiness level (§G) and every limitation are stated; nothing
      is presented as approved without a recorded approval.
