# Week 5 AI documentation: team review handoff

- **Prepared by:** Ismail (AI 2). Version v0.1, 2026-12-01.
- **Status:** 🔶 handoff for team review. It lists what the team must decide, confirm or provide.
  It approves nothing, changes no code, contract, CRS, Architecture or ADR, and adds no requirement
  that is not already in the five documents below.
- **Code baseline:** the five documents were checked against `test/week5-policy-and-mapping` at
  `e7ed797`.
- **Historical context:** the v3.0 AI Requirements (CRS), AI Architecture and AI Roadmap (AI scope,
  2026-11-11) are not in the repository. They are cited by the five documents as historical context,
  not as current requirements.

## 1. Purpose and current status

The Week 5 AI documentation covers Ismail's requirements, evaluation and validation work:

| Document                                            | Covers                                                                                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/ai/week-4-evaluation-review.md`               | Ismail's review of the week 4 evaluation and ADR-0011                                                                                         |
| `docs/ai/week-5-recitation-evaluation.md`           | The recitation pipeline as evaluation outcomes, ASR and alignment evidence, confidence handling, tajweed feedback mapping, teacher escalation |
| `docs/ai/evaluation-audio-specification.md`         | Requirements for the audio of the evaluation set                                                                                              |
| `docs/ai/evaluation-set-requirements.md`            | Dataset acceptance criteria, splits and leakage, annotation, metrics, thresholds, readiness levels                                            |
| `docs/ai/teacher-escalation-acceptance-criteria.md` | Escalation reasons R1 to R7, review data, requirements ER-1 to ER-7                                                                           |

- **The documents are ready for team review, not final approval.** Every acceptance target and
  agreement level in them is a proposal; none is approved by Mohammad. The confidence threshold in
  use, 0.95 (`DEFAULT_THRESHOLD`; ADR-0011), was chosen in week 4 against those unapproved targets
  and is provisional until week 7.
- **The evaluation set's readiness level is OPEN** (`evaluation-set-requirements.md` §G): it cannot be
  an approved evaluation, and whether it qualifies as a limited evaluation depends on consent and
  recording provenance, which are still open.
- **Escalation does not reach teachers yet:** `uncertain` results and the API fallback are saved as
  attempts, with the model, model version and `aiFailure` (ER-1 and ER-2 are partly implemented),
  but no queue, route, screen or teacher note exists, so no code delivers them to a teacher
  (`teacher-escalation-acceptance-criteria.md` §3, §5).

## 2. Decisions required from Mohammad

Educational, product, religious, consent and governance approvals only. Where Ismail is to propose
first, it says so.

| ID   | Decision required                                                                                                                                                               | Why it matters                                                                                                          | Document and section                                                        | Blocked until decided                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| M-01 | The B.8 targets (false reject ≤ 5%, false accept on memorization ≤ 15%, uncertain ≤ 30%), with the level, split and denominator each applies to                                 | Without approved targets no result can be accepted or rejected                                                          | Set requirements §F, E.2 (I-5); week 5 §10 MD3; week 4 review §2 question 2 | An "approved evaluation" (§G); the final threshold (week 7)                                          |
| M-02 | The annotator agreement level (kappa 0.6 proposed), and naming the second annotator and the supervising reviewer                                                                | Label reliability is unmeasured with one teacher                                                                        | Set requirements AN-2, AN-3, AN-5; teacher annotation guide §8.3, §8.4      | Agreement measurement; an approved evaluation                                                        |
| M-03 | Minimum dataset sizes for a limited and a broad evaluation, and recordings of more children (above all aged 6-8), with consent                                                  | The 6-8 band has 4 children; no minimum is approved                                                                     | Set requirements CO-6, CO-7; week 5 §10 MD5                                 | The minimum sizes for a limited or broad evaluation (CO-6, CO-7); claims about the youngest children |
| M-04 | The precision a pronunciation or tajweed code must reach on dev before a child hears it                                                                                         | Unmeasured codes could give children wrong feedback (madd: 0 of 7 right on dev)                                         | Week 5 §6.3 rule 1, §10 MD1                                                 | muaalem's findings reaching children (week 6)                                                        |
| M-05 | Whether an `accepted` result that does not check pronunciation (C2) or the confidence of matched words (C1) is acceptable for the pilot                                         | A policy pass is not proof of an error-free recitation                                                                  | Week 5 §4.1, §4.2, §10 MD2; week 4 review §2 question 1                     | Pilot sign-off of the current decision behaviour                                                     |
| M-06 | The Qur'an attempt limit (M1): one retry, then the second wrong reading goes to the teacher                                                                                     | The rule in force, CRS FR-QUR-005, is that the child does not move on until the reading is correct (escalation R7).     | Escalation R7, §9; week 5 §7.1 R7, §10 MD4                                  | R7 retry counting and its queue item                                                                 |
| M-07 | Arabic self-practice moving on after the second attempt with no teacher referral (M3)                                                                                           | In Arabic self-practice nothing would go to the teacher after the second attempt, unlike the Qur'an path (week 5 §7.1). | Escalation §9; week 5 §7.1                                                  | The words-stage flow                                                                                 |
| M-08 | What counts as a "wrong reading" for R7 (for example whether an `uncertain` counts), after Ismail's proposal                                                                    | Decides when a child is referred                                                                                        | Escalation §4.2 R7, §8                                                      | R7 implementation                                                                                    |
| M-09 | Which R4 failure kinds (timeout, unreachable, `ai_error`, `bad_request`, `invalid_result`) need a teacher review, after Ismail's proposal                                       | Teacher workload and whether failures are seen                                                                          | Escalation §4.2 R4, §8                                                      | The R4 queue design                                                                                  |
| M-10 | What happens after several quality rejections in a row, after Ismail's proposal                                                                                                 | A child could be asked to re-record repeatedly                                                                          | Escalation §8; week 5 §7.1, §11                                             | Recording-loop behaviour                                                                             |
| M-11 | What the child hears when a model is switched off (R5)                                                                                                                          | Learner experience under the kill switch                                                                                | Escalation §4.2 R5, §9; week 5 §7.1 R5                                      | Kill-switch behaviour in the app                                                                     |
| M-12 | What happens to a recording in progress at the 10-minute session limit (R6)                                                                                                     | Session ending without losing a child's work                                                                            | Escalation §4.2 R6, §8                                                      | Session engine design                                                                                |
| M-13 | Whether the label outcomes of taxonomy §4.2 (`correct`, `needs_practice`, `poor_audio` → the child's next step) are approved behaviour                                          | Decides what a teacher's label does                                                                                     | Escalation ER-5, §8                                                         | ER-5                                                                                                 |
| M-14 | Message wording: the long-recording message (proposed wording) and whether `FEEDBACK_CORRECT_EXCELLENT` fits a policy pass                                                      | Child-facing wording                                                                                                    | Escalation §7; week 5 §4.1                                                  | Final message texts                                                                                  |
| M-15 | Consent and governance: confirmation of model-use consent per recording, the keeper of the id-to-family list, retention (OD-04), and keeping original recordings for evaluation | Required before any recording is used (SEC-017)                                                                         | Audio spec §8 item 7, AC-1; set requirements §H, §I                         | Any classification above 'Not ready' (§G requires confirmed consent).                                |
| M-16 | Whether the existing 425 recordings qualify for the evaluation set, and how their results are labelled, after Ismail's proposal                                                 | Their capture path and provenance are unknown                                                                           | Audio spec §8 item 4; set requirements §G                                   | Using the current set beyond its stated limits                                                       |
| M-17 | Written licence confirmation for the reference recitation (L0), and whether it may be played to teachers                                                                        | The source is approved as intended, but the licence is not yet confirmed in writing                                     | Escalation ER-3, §8; week 5 §3.1                                            | Reference-word playback (ER-3)                                                                       |
| M-18 | The tolerance rules still marked 🔶: the shortened-madd example (qualified religious reviewer) and the policy for repeats and restarts (Mohammad).                              | Decides what annotators count as an error                                                                               | Set requirements §D.1; teacher annotation guide §8.1, §8.2                  | Final annotation rules                                                                               |

## 3. Technical confirmations required from Qussai

| ID   | Confirmation required                                                                                                                                                                                      | Why it matters                                                                                  | Document and section                                               | Blocked until confirmed                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------- |
| Q-01 | Whether whisper-quran can give, and the saved outputs keep, the confidence of matched words; and whether a low-confidence matched word should make the ayah `uncertain` once its effect is measured on dev | Today a low-confidence matched word can end in `accepted` (C1)                                  | Week 5 §4.2 C1, §4.3 rule 1, §9 QS1, QS2                           | Measuring C1; rule 1                                      |
| Q-02 | Whether the confidence of other words is the right confidence for an omission                                                                                                                              | An omission's confidence says nothing about the missing word (C4)                               | Week 5 §4.2 C4, §9 QS3                                             | Trusting omission findings near the threshold             |
| Q-03 | Storing the policy version, the threshold and an uncertain reason with each attempt (with Mousa)                                                                                                           | Old results cannot be explained after the threshold changes (C5, C6)                            | Week 5 §9 QS4; escalation ER-1, ER-2                               | ER-1, ER-2                                                |
| Q-04 | The missing evaluation calculations: a per-code, word-by-word count, kappa, 95% ranges, device and source breakdowns                                                                                       | The week 4 per-code table and ranges cannot be reproduced from the repository                   | Week 5 §9 QS5; set requirements §E.1, §I; week 4 review items 6, 7 | The rule for showing a tajweed code; reproducible reports |
| Q-05 | Keeping `NOT_YET_APPROVED` and unmeasured codes out of the child's result when muaalem's findings come back                                                                                                | `decide()` returns non-stopping findings as notes                                               | Week 5 §6.3 rule 2, §9 QS6                                         | muaalem's return (week 6)                                 |
| Q-06 | The technical behaviour of the kill switch: what the service returns and what the teacher sees                                                                                                             | Not built; required by NFR-AI-002 and Architecture §4                                           | Week 5 §9 QS7; escalation R5                                       | M-11; R5                                                  |
| Q-07 | Whether the test children's recordings were used to train, fine-tune or develop the current models                                                                                                         | Unseen test speakers are needed for valid test results                                          | Set requirements §C.3                                              | Claims about test results                                 |
| Q-08 | How the 425 WAV files were recorded or converted, and their actual properties (from file metadata only)                                                                                                    | Their provenance and format are unknown                                                         | Audio spec §6 item 3, §8 item 3                                    | M-16; audio spec AC-4                                     |
| Q-09 | Whether `prepare_dataset.py` should accept original browser formats and check audio properties; recording and checking each original's hash; detecting duplicates                                          | The tool takes `.wav` only, and the freeze hashes do not cover audio files                      | Audio spec §6 item 1, §8 item 5; set requirements SP-4, SP-5       | Audio spec AC-2, AC-6                                     |
| Q-10 | Which FFmpeg build an evaluation run uses, parity across environments, and recording the build in each run                                                                                                 | Parity is shown only on the 25 adult reference recordings                                       | Audio spec §6 item 4, §8 item 6, AC-10                             | AC-10                                                     |
| Q-11 | The documentation and tooling inconsistencies I-1 (gate data source), I-2 (sweep range; the ADR command lacks `--to 0.99`) and I-5 (which level and split a target applies to)                             | A rerun can differ from the report                                                              | Set requirements §E.2; week 4 review item 5                        | Reproducing the week 4 report                             |
| Q-12 | The gate change to 10 dB: record it as a deviation, or justify it on dev only (with Ismail)                                                                                                                | It was justified on all 425 recordings, test included                                           | Week 4 review item 8, §2 question 3; set requirements SP-6         | Leakage requirement SP-6                                  |
| Q-13 | Whether recordings over 60 s are kept as gate test cases (with Ismail)                                                                                                                                     | Decides audio spec AC-3                                                                         | Audio spec §8 item 8                                               | AC-3                                                      |
| Q-14 | A muaalem crash still fails the whole request (`MODEL_FAILED`, saved as `ai_error`), although muaalem no longer decides                                                                                    | A failure of a model that no longer decides still turns the attempt into the API fallback (R4). | Week 5 §7.1 R4; escalation §4.1 R4                                 | —                                                         |

## 4. Implementation confirmations required from Mousa

The documents state requirements only. The backend parts are Mousa's; where a row also needs Qussai
(AI result contract) or the screen or app owner (§6), it says so. Mousa is asked to confirm how and
when each backend part can be built.

| ID   | Item                                                                                           | Document and section                       | Depends on                  |
| ---- | ---------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------- |
| B-01 | Storing the escalation reason, policy version and threshold with an attempt (with Qussai)      | Escalation ER-1, ER-2                      | Q-03                        |
| B-02 | A teacher-review queue, and showing each finding's word, code, confidence and the reason       | Escalation ER-3, §4.2; week 5 §7.2, §9 QS8 | B-01; the screen owner (§6) |
| B-03 | Storing the teacher's label with reviewer and time, without overwriting the AI result          | Escalation ER-4, ER-7, §5                  | —                           |
| B-04 | The label deciding the child's next step                                                       | Escalation ER-5                            | M-13                        |
| B-05 | What a saved attempt's API response exposes to the child                                       | Escalation ER-6                            | The app owner (§6)          |
| B-06 | The session engine: the 10-minute limit, `INCOMPLETE`, teacher note, resuming at the same ayah | Escalation R6; week 5 §7.1 R6              | M-12                        |
| B-07 | Retry counting per child and ayah, and the R7 queue item                                       | Escalation R7                              | M-06, M-08                  |
| B-08 | Serving the reference recordings for playback                                                  | Escalation ER-3                            | M-17                        |

## 5. Implementation confirmations required from Osama

| ID   | Item                                                                                            | Document and section |
| ---- | ----------------------------------------------------------------------------------------------- | -------------------- |
| C-01 | The browser capture MIME type and its fallback                                                  | Audio spec §8 item 1 |
| C-02 | Browser recording constraints and capture settings (echo cancellation, noise suppression, gain) | Audio spec §8 item 2 |
| C-03 | The allowed values of `captureMethod` (with Ismail)                                             | Audio spec §8 item 9 |

No browser recording code exists in the inspected code (audio spec §2.1, §3).

## 6. Needs team confirmation (no owner assigned)

| Item                                                                                                                                                        | Document and section                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| The owner of the teacher-review screen and of the app that shows messages to the child                                                                      | Escalation ER-3, ER-6, §8; week 5 §7.2           |
| Who implements the historical Roadmap v3.0 week 6 item "script that turns teacher decisions into labeled data"; Ismail owns its requirements and validation | Roadmap v3.0 (historical, not in the repository) |

## 7. Evidence requests

| ID    | Evidence                                                                                                          | From                | Document and section                  |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------- |
| EV-01 | A non-sensitive summary of the GPU-machine verification of week 4 review items 1, 2 and 14, or where it is kept   | Ismail              | Week 4 review status, §3              |
| EV-02 | Consent ids checked against the consent records (not part of items 1, 2 and 14)                                   | Mohammad, Ismail    | Week 4 review §3; set requirements §H |
| EV-03 | The label counts checked against the frozen `labels.jsonl` (the counts in week 5 §5 come from a sheet copy)       | Ismail, with Qussai | Week 5 §5, §11; week 4 review §3      |
| EV-04 | The follow-ups to week 4 review items 5 to 8, and the answers to its questions 1 to 4, recorded in the repository | Ismail              | Week 4 review §2, §3                  |
| EV-05 | Whether a pull request for `docs/week5-arabic-words-feedback` (the source of M1 and M3) is open                   | Ismail              | Week 5 §7.1; escalation R7            |

## 8. Ismail's next actions

1. Send §2 to Mohammad, §3 to Qussai, §4 to Mousa and §5 to Osama; raise §6 with the team.
2. Provide EV-01, EV-03 and EV-04, and add the sign-off to the week 4 review.
3. Write the proposals that come before Mohammad's decisions: the targets with exact definitions
   (set requirements §F.2), the minimum sizes (CO-6, CO-7), M-08, M-09, M-10 and M-16.
4. Define the metrics still marked OPEN in set requirements §E.1.
5. After Q-04: the per-code analysis (week 5 §3.5); describe the teacher's `poor_audio` recordings
   (week 4 review item 13).
6. When implementations arrive: check them against the acceptance criteria; review the messages
   inside the app once a screen shows them (Roadmap week 5).

## 9. Already settled: not to be asked again

| Item                                                                                                                                                                                                                                                                                               | Where                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Mousa owns the backend; Roadmap v3.0 §3 historically gave parts of it to Ahmad                                                                                                                                                                                                                     | Week 5 header                                                  |
| Mock mode skips decoding, the gate and model inference, but still runs `decide()` on mock findings                                                                                                                                                                                                 | Week 5 §2; escalation §4.1                                     |
| Week 4 review items 1, 2 and 14 are verified on the GPU machine according to Ismail's records (results outside the repository; consent ids and label counts are not included).                                                                                                                     | Week 4 review status, §3                                       |
| R6 (session timeout and resume) is not implemented                                                                                                                                                                                                                                                 | Week 5 §7.1; escalation §4.1                                   |
| The reference recitation is Al-Husary (VerseByVerseQuran / EveryAyah), the approved intended source                                                                                                                                                                                                | Week 5 §3.1; escalation ER-3 (only the licence, M-17, is open) |
| `evaluate.py --split test` refuses to run unless `recordings.jsonl` and `labels.jsonl` match the frozen hashes; `run_models.py` runs on every recording, test included, without checking the split or the freeze; no code limits test evaluations to one per decision (a procedure, not enforced). | Set requirements SP-2, SP-3, §C.3                              |

## 10. Suggested review order

1. Mohammad: M-15 (consent and governance), which any classification above 'Not ready' depends on,
   and M-01 (targets), which an approved evaluation depends on.
2. Qussai: Q-07, Q-08 and Q-11, which decide what the current week 4 results can support.
3. Mousa and the team: §4 and §6, so the escalation requirements have owners.
4. The rest in the order of the tables.
