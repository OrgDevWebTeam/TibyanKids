# AI week 5: the Arabic word check, the kill switches and the load test

- Owner: Qussai (AI 1). Measured: 2026-12-01, on the GPU machine (RTX 3080, 12 GB).
- Roadmap v3.0 week 5 exit gate: "Arabic word check live; kill switch tested; load test numbers".
- Decides: the words-stage matching rule (ADR-0010 §4, §8), A-007.
- Code: `services/ai/app/word_check.py`, `app/adapters/arabic_words.py`, `app/pipeline.py`,
  `scripts/load_test.py`.

Only the adult reference recitation (`datasets/reference-recitation`) was used this week. No
child's recording was used.

## 1. The exit gate

| Roadmap item                                                                      | State                                                                                                                 |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Arabic word check: faster-whisper + Arabic normalisation + match to expected word | Built in the AI service: `POST /v1/arabic/word`, checked over HTTP on the GPU (§3). The API does not call it yet (§7) |
| Kill switch per model                                                             | Built and tested on the real models: `MUAALEM_ENABLED`, `WHISPER_QURAN_ENABLED`, `ARABIC_WORDS_ENABLED` (§4)          |
| Model version saved with every result                                             | Every result carries `modelVersion`, the word result too; the API saves it for recitation (`QuranAttempt`)            |
| Load test with several children at once (A-007)                                   | Done: 1, 2, 4 and 8 at once, none over 20 s (§5)                                                                      |

## 2. Decisions taken this week (all by Qussai)

1. **Matching rule for a word:** exact letters, otherwise `uncertain`, never `error`. Vowel marks,
   shadda and sukun are not compared (Whisper writes almost none). ADR-0010 §4.
2. **The word endpoint** takes `audio`, `attemptId` and `expectedWord` (Architecture §2), one
   Arabic word of 1 to 30 characters, and returns the recitation result format with no findings
   (NFR-AI-002). The same quality gate runs first, unchanged.
3. **Kill switches** are settings in the AI service, read at startup: a switched-off model is
   never loaded. The gate still runs; a recording that passes gets `model: "none"`,
   `modelVersion: "off"`, `decision: "uncertain"`. `/health` lists the model as `off`.
4. **A quran-muaalem crash no longer fails a request** (week 4, open question 6): it does not
   decide since OD-02, so it is logged and whisper-quran's answer is returned.
5. **The word mock** answers `uncertain` when the word's letter count divides by 3, otherwise
   `accepted`; under 1 KB is `too_short`.
6. **The load test** sends ayat and words mixed, every child of a round at the same moment.
7. **Ismail's handoff:** answers in `docs/ai/arabic-word-stage-feedback.md` §1.5; the six
   words-stage texts in a separate file, `packages/contracts/schemas/arabic_word_messages_v1.json`,
   with a words-stage key for unclear audio.

## 3. The Arabic word check

Over HTTP, with all three models loaded, the 97 words of the reference recitation (ADR-0010 §1),
each checked against its own word and against a different word:

|                                       | Result                              |
| ------------------------------------- | ----------------------------------- |
| Right word: accepted                  | 29 of 97 (30%)                      |
| Right word: `uncertain`, read again   | 61 of 97                            |
| Rejected by the gate                  | 7 of 97 (6 `too_noisy`, 1 `silent`) |
| Wrong word: accepted (false accept)   | 0 of 97                             |
| Seconds per word over HTTP, p50 / p95 | 0.39 / 0.50                         |

These are an adult reciter's words cut from flowing recitation. A child reading one vowelled word
sounds different, so 30% is not the children's number; their word set is ADR-0010 question 1.
What it shows: the check never accepted a wrong word, and a correct word that is not heard
exactly asks the child to read again instead of calling it wrong.

## 4. Kill switches

Over HTTP, the 25 reference recordings at the 3 levels (75 requests each):

| Setting                       | Result                                                                    |
| ----------------------------- | ------------------------------------------------------------------------- |
| All models on                 | The same 75 answers as `main`                                             |
| `MUAALEM_ENABLED=false`       | 75 `accepted` by whisper-quran, as with muaalem on; `/health` says `off`  |
| `WHISPER_QURAN_ENABLED=false` | 75 `uncertain`, `model: none`, `modelVersion: off`; `/health` says `off`  |
| `ARABIC_WORDS_ENABLED=false`  | Tested with a fake model (`tests/test_word_check.py`); same rule as above |

## 5. Load test (A-007)

`scripts/load_test.py`, all three models loaded (6763 MiB of GPU memory in use, of 12 GB), 25 rounds at each level.
In every round all children send at the same moment, half an ayah and half a word. The service
checks one recording at a time (`MODELS_LOCK`), so the others wait.

| At once | Kind | Requests | p50 s | p95 s | Max s | Over 20 s | Failed |
| ------- | ---- | -------- | ----- | ----- | ----- | --------- | ------ |
| 1       | ayah | 13       | 1.16  | 2.35  | 2.35  | 0         | 0      |
| 1       | word | 12       | 0.28  | 0.54  | 0.54  | 0         | 0      |
| 2       | ayah | 25       | 1.36  | 1.58  | 2.68  | 0         | 0      |
| 2       | word | 25       | 0.25  | 0.36  | 0.42  | 0         | 0      |
| 4       | ayah | 50       | 2.02  | 3.04  | 4.46  | 0         | 0      |
| 4       | word | 50       | 0.40  | 0.71  | 1.53  | 0         | 0      |
| 8       | ayah | 100      | 3.42  | 5.51  | 6.75  | 0         | 1      |
| 8       | word | 100      | 0.69  | 2.15  | 2.37  | 0         | 0      |

Two more runs at 8 at once (200 requests each): ayat 3.6 to 3.8 s p50, 5.5 to 5.6 s p95, 9.0 s
at most; words 0.7 s p50, 1.9 to 2.3 s p95, 5.6 s at most; nothing failed.

- **A-007 holds up to 8 children recording at the same moment:** the slowest of 775 requests took
  9.0 s, under the API's 20 s.
- **The one failure** was on the client side: the service logged 374 of the 375 requests, so one
  never arrived. It did not happen again in 400 more requests at 8 at once. The API's fallback
  would have marked that attempt `uncertain`.
- Requests wait in line: an ayah takes about 1 s of GPU time (gate 0.1 s, quran-muaalem 0.4 s,
  whisper-quran 0.6 s in the service log) and a word about 0.3 s, so the wait grows with the number
  of children recording at the same moment. The pilot's number is not set (§8, question 1).

## 6. Checks

- `pytest` in `services/ai`: 365 passed (was 302 after week 4).
- The real service over HTTP, 25 reference recordings at 3 levels, `main` against this branch with
  timings removed: identical, with two models and with all three loaded.
- The kill switches and the word endpoint on the real models (§3, §4).

## 7. Not done, or different from the plan

| Item                                                                                                                                       | Who                   |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| The API does not call `POST /v1/arabic/word` yet: the AI client and the Arabic module are Ahmad's (Roadmap §3)                             | Ahmad                 |
| Week 4 exit gate, "a child completes a surah with the real model": the API saves real results, but the web app has no recording screen yet | App side              |
| Architecture §4 "models disagree → uncertain": since OD-02 whisper-quran decides alone (ADR-0011). Mohammad should know                    | Mohammad              |
| The children's word recordings (ADR-0010 question 1): need the separate consent (SEC-017)                                                  | Mohammad, then Ismail |
| "Review feedback messages inside the app" (Ismail's week 5 item) waits for the app to show them                                            | Ismail, after the app |

## 8. Open questions

| #   | Question                                                                                                            | Who             | Needed by     |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------- | ------------- |
| 1   | The pilot's number of children recording at the same moment, to check against §5                                    | Mohammad        | Week 7        |
| 2   | When a word may be called `error`: after the children's word set (false errors measured by age band)                | Qussai + Ismail | After the set |
| 3   | The gate on children's single words (min 0.3 s of speech, 10 dB): check it on their recordings                      | Qussai + Ismail | With the set  |
| 4   | The words-stage texts still open: self-practice delayed text, `too_long`, moving on after the second attempt        | Ismail          | Week 6        |
| 5   | Approvals M1 to M4 in Ismail's handoff (retries, 30 s recording, self-practice, strict matching on the Qur'an path) | Mohammad        | Week 6        |
