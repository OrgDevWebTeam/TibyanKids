# AI statistics contract (v1.0)

- Owners: Qussai (what the numbers are), Maya (the API endpoint), Osama (the admin screen, FE-14).
- Status: proposed by Qussai on 2026-12-07, to agree with Maya. Week 6 item AI-06.
- Schema: `packages/contracts/src/aiStats.ts` (`aiStatsSchema`, `aiStatsQuerySchema`).
- Example: `packages/contracts/data/ai_stats_example.json`, made up but consistent, for building the
  screen before real data exists. `aiStats.test.ts` checks it against the schema.

The admin page shows how the AI is doing with the real children: how long a check takes, how often
the model is unsure, how often the AI service failed, and what teachers decided on the ayat sent to
them. The API computes everything from data it already saves. The AI service is not called.

## Decisions (Qussai, 2026-12-07)

1. **The API computes the numbers on request**, from `QuranAttempt`, `ArabicAttempt` and
   `TeacherNote`. No new collection and no job.
2. **A window of UTC days**, `from` and `to`, both included. Default: the last 7 days, today
   included. At most 90 days.
3. **Contents:** latency and decisions, fallbacks, escalations and teacher decisions, split by
   level, age band and model version.
4. **Small groups are hidden.** Counts are always shown. A rate, a time or a percentile of a group
   with fewer than 5 items is `null`, so one row cannot be read as one child.
5. **Numbers only.** No child, family or teacher id, no audio and no text. The strict schema rejects
   any other field.

## Endpoint

`GET /api/v1/admin/ai-stats?from=2026-12-01&to=2026-12-07`, platform admin only (the admin routes'
`authorize("platform_admin")`).

| Query  | Rule                                                                       |
| ------ | -------------------------------------------------------------------------- |
| `to`   | `YYYY-MM-DD`, UTC. Default: today                                          |
| `from` | `YYYY-MM-DD`, UTC. Default: `to` minus 6 days                              |
| Errors | 400 when a date is not `YYYY-MM-DD`, `from` is after `to`, or over 90 days |

The response is checked with `aiStatsSchema` before it is sent. The API may cache it for a minute.

## How each number is computed

### Which records count

| Part     | Records                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------- |
| `ayat`   | `QuranAttempt` with `createdAt` in the window. Every saved try counts, retries too             |
| `words`  | `ArabicAttempt` with `stage: "words"`, a `result`, and `createdAt` in the window               |
| Not here | Quality rejections and unreadable audio: they are never saved, they are not attempts (VAL-014) |

### One group (`total` and every row of a breakdown)

| Field                | Rule                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| `attempts`           | Number of records in the group                                                                      |
| `decisions`          | Count of `result.decision`: the model's decision, not the teacher's. Fallbacks are `uncertain`      |
| `decisionRates`      | Each count divided by `attempts`, rounded to 3 decimals. `null` under 5 attempts                    |
| `fallbacks`          | Records with `aiFailure` set (the API saved its fallback result)                                    |
| `fallbacksByFailure` | Those counted by `aiFailure`: `timeout`, `unreachable`, `ai_error`, `bad_request`, `invalid_result` |
| `fallbackRate`       | `fallbacks` divided by `attempts`, 3 decimals. `null` under 5 attempts                              |
| `latencyMs`          | `p50`, `p95` and `max` of `result.processingMs`, whole milliseconds. `null` under 5 attempts        |

- **Percentile:** nearest rank. Sort the values from small to large; p50 is the value at position
  `ceil(0.50 × n)` and p95 the value at `ceil(0.95 × n)`, counting from 1.
- **Latency includes fallbacks.** A fallback's `processingMs` is how long the API waited before it
  gave up (about 20 000 ms on a timeout), so a slow AI service shows in `max` and `p95`.
- **Words never have `error`:** a word the model does not hear exactly is `uncertain` (ADR-0010 §4).

### Breakdowns

| Breakdown      | Rows                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| `ayat.byLevel` | `beginner`, `intermediate`, `advanced`, always all three, in that order (the attempt's `level`)             |
| `*.byAgeBand`  | `6-8`, `9-11`, `12-14`, always all three, in that order: the child's age band **today**, from `dateOfBirth` |
| `*.byModel`    | One row per `result.model` + `result.modelVersion` seen, most attempts first                                |

- In `byModel`, `model: "none"` is not a model: `modelVersion: "none"` is the API's fallback, and
  `"off"` a model switched off by its kill switch. A new model version gets its own row, so a model
  or threshold change can be compared with the one before it.
- Every breakdown adds up to `total`.

### `escalations` (teacher notes)

| Field             | Rule                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `opened`          | `TeacherNote` with `createdAt` in the window                                                                                    |
| `openedBySource`  | Those by `source`: `uncertain_ayah`, `retry_limit`, `incomplete_session`, `review_sample`. Arabic readings are in `opened` only |
| `decided`         | Notes with `decidedAt` in the window, whenever they were opened                                                                 |
| `openNow`         | Notes with `status: "open"` at the time of the request, from any date: the teachers' queue                                      |
| `hoursToDecision` | `p50` and `p95` of `decidedAt − createdAt` over the `decided` notes, in hours, 1 decimal. `null` under 5                        |

### `teacherAgreement`

Over the notes decided in the window (the same notes as `escalations.decided`):

| Field             | Rule                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `uncertainAyat`   | Notes with source `uncertain_ayah`, counted by decision: `correct`, `needs_practice`, `poor_audio` |
| `reviewSample`    | The same for source `review_sample`: ayat the model **accepted**, checked by a teacher anyway      |
| `missedErrorRate` | `needsPractice / (correct + needsPractice)` of the review sample, 3 decimals. `null` under 5       |

- `missedErrorRate` is the live estimate of the false-accept rate: how often the model let a child go
  on although the teacher found a mistake. It is the number to compare with week 4 (ADR-0011).
- `uncertainAyat` shows what the model's unsure ayat really were: many `correct` means the
  threshold sends teachers work they did not need.
- `poor_audio` is left out of `missedErrorRate`: that recording could not be judged.

### `days`

One row per date of the window, oldest first, every date even with no records. Counts only (no
rates), so a chart can show the trend: `ayatAttempts`, `ayatUncertain`, `wordAttempts`,
`wordUncertain`, `fallbacks` (ayat and words), `escalationsOpened`.

## What the numbers do not show

- **Decisions are the model's.** A teacher's later decision does not change `decisions`; it is in
  `teacherAgreement`.
- **The age band is today's.** A child who has a birthday moves to the next band for all their past
  attempts.
- **Small windows are noisy.** With few attempts, rates move a lot from week to week (see the ranges
  in `docs/ai/week-4-evaluation.md` §3).

## Changing the contract

Change `aiStats.ts`, the example and this doc in the same pull request, and raise `AI_STATS_VERSION`.
Adding a field is a minor change (1.1); removing or renaming one is a major change (2.0) and needs
Osama's screen changed at the same time.
