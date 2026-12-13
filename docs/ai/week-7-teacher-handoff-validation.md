# AI week 7: teacher handoff validation and content acceptance status

- Owner: Ismail (AI 2). Written: 2026-12-13. Ticket KAN-76.
- Checked on `main` at commit `be9d9fa` (#172). Every file and line below is at that commit.
- **Read-only check.** No source file was changed and no gap was fixed. No recording, dataset or
  `.env` file was opened, so no deployed setting was checked.
- Used by: the owners of the gaps in §4 and of the questions in §7.

**Result.** The API side of the handoff works as written, and its tests pass. The web app does not
use all of it yet: it sends every recording as `beginner`, so policy v1 never acts and level-ups stop
at level 2 (§4, gaps 1 and 2). Teachers also see only one of the three kinds of note (gap 4). The
content half of KAN-76 is still waiting for the religious reviewer (§6).

## 1. What was checked

The path from a child's recitation to the teacher's decision, in 8 steps. For each step: the code,
the existing test that covers it, and the gaps.

**Status.** "OK" means that the code does what the step says and that an existing test covers it.
"Gap" points to §4.

## 2. The 8 handoff steps

| Step                                               | Where                                                                                                                                                                                                                                                                                                                        | Test                                                                                                                                                                                                                                                                                                                                                  | Status                   | Note                                                                                                                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. An `uncertain` ayah makes a note                | `notesFor`, `apps/api/src/notes/noteRules.js:56-67`; `makeSessionNotes`, `apps/api/src/notes/sessionNotes.js:36`                                                                                                                                                                                                             | `note-rules.test.js`: "one note for each uncertain ayah, with its last uncertain attempt"; `teacher-notes.test.js`: "the job makes each ended session's notes once"                                                                                                                                                                                   | OK                       | A job makes the notes every 5 minutes, once the session has ended. A late result gets no note (gap 9)                                                                                            |
| 2. Policy v1 reaches the API and makes a note      | `check_pronunciation`, `services/ai/app/policy.py:79`, called in `services/ai/app/pipeline.py:148`; `send`, `apps/api/src/ai/aiClient.js:68-73`; `createRecitationAttempt`, `apps/api/src/controllers/recitationController.js:88-102`; `countAttempt`, `apps/api/src/controllers/quranSessionController.js:125`; then step 1 | `test_policy.py`: `test_a_sure_muaalem_pronunciation_error_sends_an_accepted_ayah_to_the_teacher`; `test_pipeline.py`: `test_a_sure_muaalem_pronunciation_error_sends_the_ayah_to_the_teacher` (left to CI, §3); `aiClient.test.js`: "returns a valid result as it is"                                                                                | Gap 1 (web, API)         | Each link is correct, but the rule never acts at `beginner`, the only level the app sends. No test covers the whole path (gap 8)                                                                 |
| 3. Review sample of `accepted` ayat                | `inReviewSample`, `apps/api/src/notes/noteRules.js:41`; default, `apps/api/src/config/env.js:86`                                                                                                                                                                                                                             | `note-rules.test.js`: "the review sample takes accepted ayat only, never one already sent as uncertain" and "the sample is about the share asked for, and always the same for an attempt"; `teacher-notes.test.js`: "the review sample sends accepted ayat too"                                                                                       | API OK, gap 4 (web)      | `REVIEW_SAMPLE_PERCENT` is 10 by default. HMAC-SHA256 of the attempt id, with a key made from `JWT_SECRET`. No test checks the default                                                           |
| 4. A session that runs out of time makes a note    | `endTimedOutSession`, `apps/api/src/quran/quranSessions.js:16`; `notesFor`, `apps/api/src/notes/noteRules.js:83-90`                                                                                                                                                                                                          | `note-rules.test.js`: "a session that ran out of time gets a note where it stopped"; `quran-sessions.test.js`: "the timer job ends sessions nobody touches"                                                                                                                                                                                           | API OK, gap 4 (web)      | The only answer the API takes is `noted`                                                                                                                                                         |
| 5. An `error` ayah makes no note                   | `notesFor`, `apps/api/src/notes/noteRules.js:49-92`                                                                                                                                                                                                                                                                          | `note-rules.test.js`: the first test of step 1 and the first test of step 3 both hold an `error` ayah                                                                                                                                                                                                                                                 | OK                       | Documented in `docs/ai/week-6-evaluation-report.md:43-47` and `apps/api/src/notes/teacherLabels.js:7-9`. The child repeats the ayah (FR-QUR-005)                                                 |
| 6. The teacher's decision                          | `apps/api/src/routes/teacherRoutes.js:59` and `:115`; `decideNote`, `apps/api/src/controllers/teacherNoteController.js:107`; `findAssignedChild`, `apps/api/src/teaching/assignedChild.js:56`                                                                                                                                | `teacher-notes.test.js`: "only the child's teachers, and only while assigned (security gate 2)" and "deciding closes the note once, is audited, and overrides the model"; `teacher-review.test.js`: "needs_practice names the mistakes, which replace the model's in the profile" and "poor_audio: not the child's error, the attempt does not count" | API OK, gaps 5, 6, 7, 10 | See "The decision" below                                                                                                                                                                         |
| 7. Level-up with the teacher's confirmation (#156) | `getLevelUpEligibility`, `apps/api/src/quran/levelUp.js:13`; `confirmLevelUp`, `apps/api/src/controllers/levelUpController.js:24`                                                                                                                                                                                            | `level-up.test.js`: "does not count unresolved uncertain sessions", "counts uncertain results accepted by a teacher" and "teacher errors and poor audio override AI acceptance"                                                                                                                                                                       | API OK, gaps 2, 3        | Needs 3 completed sessions with every ayah accepted. The teacher's decision is read before the model's, so an undecided `uncertain` ayah blocks its session. An open review-sample note does not |
| 8. What the child and the parent are told          | Child: `apps/web/src/features/quran/session-state.ts:76`, `apps/web/src/pages/quran-page.tsx:392-399`. Parent: `apps/api/src/quran/quranSessions.js:31-45`, `apps/web/src/pages/dashboard/notifications-page.tsx:249-252`                                                                                                    | `session-state.test.ts`: "sends an uncertain ayah to the teacher and moves on"; `quran-sessions.test.js`: "is incomplete after 10 minutes, tells the parent once, and resumes there"                                                                                                                                                                  | OK, gap 11               | See "The messages" below                                                                                                                                                                         |

**The decision (step 6).**

- **Who:** a teacher with an active assignment to the child, while the child and the family are
  active. Another teacher gets 404, a parent 403.
- **Saved on the note:** `status: closed`, `decision`, `errors`, `decidedBy` and `decidedAt`. A second
  decision gets 409. Each decision is audited.
- **Copied to the attempt:** `teacherDecision` is `accepted` for `correct`, `error` for
  `needs_practice` and `poor_audio` for `poor_audio`. The named errors go to `teacherFindings` with
  their category. The model's own result is kept, and the learner profile is built again.

**The messages (step 8).**

- **Child, `uncertain` ayah:** "Waiting for the teacher" and "Blessed effort! Your teacher will listen
  to this one" (`apps/web/src/i18n/dictionaries/en.json:974-975`). The matching key is
  `FEEDBACK_TEACHER_REVIEW`, but the screen shows its own text, chosen by the decision.
- **Parent, incomplete session:** "{child}: thank you for the effort today! We will continue tomorrow
  from where we stopped.", and under it "The 10 minutes ended before the surah was finished. Next time
  it starts where it stopped." (`en.json:949`).

## 3. Test results

Run on 2026-12-13 at `be9d9fa`, only the test files that cover the 8 steps.

| Area       | Files                                                                                                                                                             | Passed | Failed |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ |
| API        | 11: note rules, teacher labels, teacher notes, teacher review, teacher listening, level-up, Quran sessions, session rules, recitation, learner profile, AI client | 112    | 0      |
| Web        | 4: `session-state`, `quran-api`, `teacher-api`, `review-format`                                                                                                   | 30     | 0      |
| Contracts  | 1: `ai.test.ts`                                                                                                                                                   | 6      | 0      |
| AI service | 1: `test_policy.py`                                                                                                                                               | 50     | 0      |

- **Left to CI:** `test_pipeline.py`, `test_main.py` and `test_contract.py`. They need model packages
  that were not installed on this machine. The CI job "AI service (pytest)" installs them and runs the
  whole suite (`.github/workflows/ci.yml:69-91`). Its result for this commit was not checked here.
- **MongoDB version:** the API tests ran on MongoDB 8.3.16 here. CI uses 7.0.14
  (`.github/workflows/ci.yml:64`).
- **The web tests check logic only.** They do not open the child's or the teacher's screens. What this
  report says about the screens comes from reading the code.

## 4. Gaps

None of these makes a test fail: the existing tests do not cover them.

| #   | Gap                                                                                   | Evidence                                                                                                                                                           | Owner area            | Impact on the teacher handoff                                                                                                                                                 | Priority |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | The app sends every recording as `beginner`, and the API does not check the level     | `apps/web/src/pages/quran-page.tsx:147`, `apps/api/src/validations/recitationValidation.js:30`, `services/ai/app/policy.py:29`                                     | web + API             | Policy v1's pronunciation check never sends an ayah from the app to the teacher                                                                                               | High     |
| 2   | A child at Quran level 2 or above can never become eligible for a level-up (from 1)   | `apps/api/src/quran/levelUp.js:48`                                                                                                                                 | web + API             | Only intermediate or advanced attempts count from level 2, so there is nothing for the teacher to confirm                                                                     | High     |
| 3   | No level-up screen for the teacher                                                    | The routes are in `apps/api/src/routes/teacherRoutes.js:68-74`; nothing in `apps/web/src` calls them                                                               | web                   | A teacher cannot confirm a level-up in the app                                                                                                                                | High     |
| 4   | Review-sample and incomplete-session notes are not shown to the teacher               | `apps/web/src/pages/teacher/reviews-page.tsx:28-30` and `:50`                                                                                                      | web (design pending)  | These notes are made but never reviewed in the app, so a wrongly accepted ayah is not noticed                                                                                 | High     |
| 5   | By default a teacher cannot listen to the recording                                   | `apps/api/src/config/env.js:48` and `:84`; `apps/api/docs/audio-retention.md:61-62`                                                                                | PM, then API settings | The teacher decides without the recording, although the child is told that the teacher will listen. **Only the defaults in the code were checked, not the deployed settings** | High     |
| 6   | The review form does not offer `poor_audio`                                           | `apps/web/src/features/teacher/review-format.ts:21-25`                                                                                                             | web                   | A recording that cannot be judged is marked `correct` or `needs_practice`, or its note stays open                                                                             | Medium   |
| 7   | The teacher cannot name the mistakes                                                  | `apps/web/src/features/teacher/teacher-api.ts:245`                                                                                                                 | web                   | `teacherFindings` stays empty. After `needs_practice` the learner profile uses the model's findings instead (`apps/api/src/learner/learnerProfile.js:16-20`)                  | Medium   |
| 8   | No test covers the whole path from the upload to the note                             | `apps/api/tests/api/teacher-notes.test.js:72-100` writes ended sessions directly to the database                                                                   | API + AI service      | Each part is tested, but a break between two parts could go unnoticed                                                                                                         | Medium   |
| 9   | An `uncertain` result that arrives after the 10 minutes makes no note                 | `apps/api/src/quran/sessionRules.js:39-40`, `apps/api/src/notes/noteRules.js:57`                                                                                   | API                   | The attempt is saved but not counted in the session, so the teacher is not asked to check it                                                                                  | Low      |
| 10  | The decision is saved in two separate steps                                           | `apps/api/src/controllers/teacherNoteController.js:126-152`                                                                                                        | API                   | If the second step fails, the note is closed but the attempt has no teacher decision, and trying again gets 409                                                               | Low      |
| 11  | The messages to the child and the parent are copied by hand; no test checks the words | `apps/web/src/i18n/dictionaries/en.json:975`, `apps/api/src/quran/quranSessions.js:40-41`, `packages/contracts/schemas/safe_messages_v1_1.json:63-66` and `:78-82` | web + API             | The texts already differ slightly from the safe messages file and can drift further                                                                                           | Low      |

## 5. Impact on the AI evaluation

The AI-08 export (`apps/api/scripts/export-teacher-labels.js`) writes one row for each closed note on
an attempt. It was not run for this report. From reading the code, reviews made in the app will give it:

| Missing from app reviews   | Because of | What cannot be measured from app data yet                                                                                                 |
| -------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `review_sample` decisions  | Gap 4      | **False accepts.** `missedErrorRate` in the admin statistics needs the same decisions (`apps/api/src/services/aiStatsService.js:308-313`) |
| `poor_audio` decisions     | Gap 6      | Recordings that passed the quality gate but that a teacher could not judge                                                                |
| Named errors (word + code) | Gap 7      | **Word-level labels**, and `needs_practice` by category                                                                                   |

- **What can still arrive:** `uncertain_ayah` notes marked `correct` or `needs_practice`, so unneeded
  reviews can be counted. Two limits apply: every row has the level `beginner` (gap 1), and with the
  default settings the teacher decides without the recording (gap 5).
- **False rejects** cannot be measured from notes in any case: an `error` makes no note (§2, step 5).

## 6. Content acceptance status

The other half of KAN-76. **Nothing is signed yet.**

| Item                                               | Status at `be9d9fa`                                                                                                                                                                                                                                                               | Source                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Gate 18 package                                    | **Pending O-04.** The sign-off block is not filled in, and the gate 18 row of the sign-off table in `docs/SECURITY-GATES.md` is empty                                                                                                                                             | [tajweed-signoff-package.md](tajweed-signoff-package.md), header and §8  |
| Four messages in the second-person singular        | Reported by Ismail in the PR #160 review and to the team. **Not changed:** `FEEDBACK_TEACHER_REVIEW`, `FEEDBACK_RETRY_LIMIT_MOVE_ON`, `FEEDBACK_ANALYSIS_DELAYED`, `FEEDBACK_SESSION_TIMEOUT`. Writing rule 1 asks for we-forms or impersonal forms                               | Package §6.3; `packages/contracts/schemas/safe_messages_v1_1.json:63-82` |
| Two Quran screen texts, `incorrect` and `notClear` | Reported by Ismail in the PR #160 review and to the team. **Both changed on `main` in #165** (2026-12-12), after the package was prepared: `incorrect` no longer starts with "أوشكت!", and `notClear` now has the words of `FEEDBACK_AUDIO_UNCLEAR`. The new texts are not signed | Package §6.1; `apps/web/src/i18n/dictionaries/ar.json:971` and `:973`    |

- **The package is still current for what it asks the reviewer to sign.** It was built from `3cad1ff`.
  The safe messages, `policy.py`, the taxonomy and the safety boundaries document have not changed
  between that commit and `be9d9fa`.
- **Its §6.1 is out of date.** Three of the four screen texts it quotes have changed since:
  `incorrect`, `notClear` and `teacherWillListen`. `teacherWillListen` also changed in #165, to
  "جهد مبارك! سيستمع المعلّم إلى هذه التلاوة" (no second person; `ar.json:975`).
- **The screen still shows its own texts**, not the safe messages (gap 11). As the package says, a
  sign-off on its §2 does not cover what the child sees until the screen uses the reviewed texts.

## 7. Open questions

| #   | Question                                                                                                               | Who decides                                                             | Source                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | How many days is a recording kept (OD-04), and may an assigned teacher listen to it?                                   | PM                                                                      | Gap 5; `apps/api/docs/audio-retention.md:61-62` |
| 2   | Where does the recitation level come from: does the API take it from the child's Quran level, or does the app send it? | API + web (proposed)                                                    | Gaps 1, 2                                       |
| 3   | How does the teacher see review-sample and incomplete-session notes, choose `poor_audio` and name the mistakes?        | Designer, then web (proposed)                                           | Gaps 4, 6, 7                                    |
| 4   | Is the level-up screen part of the pilot?                                                                              | PM (proposed)                                                           | Gap 3                                           |
| 5   | Should an `uncertain` result that arrives after the 10 minutes still go to the teacher?                                | PM, then API (proposed)                                                 | Gap 9                                           |
| 6   | Are the four second-person messages approved as they are, or changed?                                                  | Mohammad and Ola (wording), then the religious reviewer (O-04) confirms | §6; package §6.3                                |
| 7   | Does the Quran screen switch to the safe messages, or does the reviewer also sign the screen's own texts?              | Ismail + web, with the reviewer (O-04) (proposed)                       | §6; package §6.1                                |
