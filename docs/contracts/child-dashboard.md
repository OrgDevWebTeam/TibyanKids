# Child Dashboard API

Use `/api/v1/children/:id` as the prefix. The family's parent or the child's own QR login can use these routes. New learning and pet operations require an active child and active parental consent. Other families receive 404. A QR login requesting a sibling receives 403.

## Placement (FR-ONB-002)

The test is for plans that have it (`placementTest` in [admin-plans.md](admin-plans.md#limits)): every paid plan, not the free one. Without it, `POST` answers 409 `plan_limit` and `GET /placement` lists only the parts already done.

One test in two parts, an Arabic part and then a Quran part, each one Assessment. The rules are in `docs/ai/placement-test-design.md`; the API applies them and leads the test. It gives one item at a time, and the answer to each request is the next item. The app never receives a right answer, a rule, a mark, or a level before the end.

| Route                                          | Body                                                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET /placement`                               |                                                                                                                            |
| `POST /placement`                              | `{ "track": "arabic" }`, then `{ "track": "quran" }`                                                                       |
| `POST /placement/:assessmentId/answers`        | `{ "code": "<item.code>", "choice": "<choice.id>" }`                                                                       |
| `POST /placement/:assessmentId/readings/:code` | multipart: `clientAttemptId` and one of `audio` (an audio file, 5 MB at most), `timedOut=true` or `withoutMicrophone=true` |

`POST /placement` starts a part (201) or gives back its open item (200), the same one with its choices in the same order. Every `POST` answers with `placement`, while the part is open:

```json
{
  "status": "success",
  "placement": {
    "id": "<assessmentId>",
    "track": "arabic",
    "status": "in_progress",
    "item": {
      "code": "AR-L-2",
      "kind": "listen_choice",
      "step": "letters",
      "prompt": { "ar": "...", "en": "Listen. Which letter do you hear?" },
      "audioUrl": "/api/v1/arabic/letters/L-KHA/sound",
      "choices": [{ "id": "b", "ar": "...", "en": "..." }]
    }
  }
}
```

| `kind`          | Also has                                                                    |
| --------------- | --------------------------------------------------------------------------- |
| `choice`        | `choices`, and `text` (Arabic) or `ayah` above them                         |
| `listen_choice` | `choices` and `audioUrl`, the letter's recording                            |
| `read_word`     | `word`, `seconds` (30), `readAgain`, `unclear` and `offerWithoutMicrophone` |
| `read_ayah`     | `ayah`, `seconds` (55), `readAgain`, `unclear` and `offerWithoutMicrophone` |

- `step` is `letters`, `words` or `reading` in the Arabic part, `quran_circle` or `passage` in the Quran part.
- `ayah` is `{ surah, ayah, surahName: { ar, en }, text }`, from the reference text.
- `readAgain`: the ayah was heard, but its check came back `uncertain`, so it is read once more. Two heard readings of an item at most.
- `seconds`: when the time runs out the app sends what was recorded, as `audio`. A full-length ayah stays under the AI service's 60 s limit.
- `timedOut=true`: the time ran out and nothing was recorded. It is not a reading (`unclear.reason` `timed_out`). After 6 on one item the item closes as not heard, so an older page that sends it in a loop still ends.
- `withoutMicrophone=true`: the child goes on without the microphone. The item closes as not heard; the app sends it for each reading item left.
- `unclear`: `{ "reason": "...", "count": 2 }` when the last recording was not a reading, else null. It is not counted and the same item stays open. `count` is how many unclear recordings the item has had; AI failures are not among them.
- `offerWithoutMicrophone`: true after 3 unclear recordings of the item. The app then also offers "Go on without the microphone", so no child is kept.
- `notice`: `"not_checked"` on the next item when the AI service could not check the last one twice. That item is closed: an ayah is left out of the count, a word counts as not accepted.

| `unclear.reason` | When                                                                          | The child sees                   |
| ---------------- | ----------------------------------------------------------------------------- | -------------------------------- |
| `silent`         | the AI service heard no speech                                                | we couldn't hear you             |
| `too_short`      | less than 0.3 s of speech                                                     | we couldn't hear you             |
| `empty`          | an empty audio file (Stop before anything was recorded)                       | we couldn't hear you             |
| `unreadable`     | the AI service could not decode the audio (`DECODE_FAILED`, `DECODE_TIMEOUT`) | it didn't come through           |
| `too_noisy`      | speech less than 10 dB above the noise around                                 | noise around                     |
| `too_long`       | more than 30 s of speech, or a recording over 60 s                            | too long                         |
| `timed_out`      | `timedOut=true`                                                               | time ran out                     |
| `ai_unavailable` | the AI service is down, too slow or gave an invalid answer (once)             | we can't check now, it's not you |

Only the reason code is saved, never audio or a transcript. Two requests for the same item at the same moment count once: the one that loses gets the item as it now is.

When a part ends, `placement` has no item. After the Arabic part:

```json
{
  "placement": { "id": "...", "track": "arabic", "status": "completed", "next": "quran" },
  "reward": { "xp": 10 }
}
```

`next` is the part that follows, to start with `POST /placement`. When it is null the test is over and `level` is the child's starting level by name (`docs/contracts/child-level.md`). A level the teacher confirmed skips its part, Arabic or Quran.

`GET /placement` gives `tracks`, in order: `{ track, status, id?, completedAt? }`, with `level` (0, 2 or 4; 0 to 5 for older tests) once no part is left. The score is no longer sent.

- **400:** an item the test did not ask, a choice it does not have, or no audio. **409:** the part is finished, the teacher confirmed that part's level, the Arabic part is not done yet, or an older test has to start again (`POST /placement`). **403:** no active consent. **429:** too many recordings.
- The same answer or the same `clientAttemptId` sent twice counts once, and gives the open item.
- The audio goes to the AI service with an id made of the assessment and the item, and is never kept. Only the decision and the counts are saved: never a transcript, a Quran or Arabic attempt, or a teacher note.
- When too little of the passage was clear, the Assessment is saved with `provisional: true`. No route returns it yet.

**Removed:** `answer` in the body of `POST /placement`, `answers` (every answer at once) in `POST /placement/:assessmentId/answers`, and `questions`, `savedAnswers`, `score`, `right` and `total` in the answers.

## Growth

Each domain in the growth answer also has `summary: { ar, en }`, or null before anything is assessed, and `evidenceBySource`: the number of pieces of evidence from each source.

What the child did on the planets counts too, also when its content has no competency: Arabic steps, Faith and Character answers, finished lessons and stories, placement tests and home tasks the parent saw (`apps/api/docs/growth-model.md`).

`history` runs from `createdOn`, the day the child was added, to today, the running week or month included. `?period=week` gives a point a week, `month` a point a month and `year` a point a month for the last 12 months at most. `step` (`day`, `week` or `month`) is what one point covers: with fewer than three points, a finer step is used. `?from=&to=` picks other days, up to 366.

In `history` each domain also has `minutes`: the minutes a day the child was on its planet, an average over the days of the point. `future_skills` is the Story planet. The app counts the time while a planet is open (`planet-time`, `admin-plans.md`); a day without a count is estimated from what the child did, as in the weekly report. `narrative` says where that time is heading.

Each domain has `counts`, or null for Quran: `{ observations, storyDecisions }` for Character, `{ readingSessions, newLetters }` for Arabic, `{ challenges, projects }` (stories finished, story missions done at home) for Future Skills and `{ routines, quranSessions }` (home tasks done, Quran sessions) for Faith.

## Status at a glance

`GET /children/:id/status` gives each domain, Quran too, its `xp` of the last seven days, `percentage` (100 XP on one planet fill it), `previousPercentage` of the seven days before, and `change` and `trend` between them, both null when neither week had XP. The XP is the child's own rewards: a story counts for the Story planet (`future_skills`), a home mission for its domain, and a placement test for none. `evidenceStatus` is `sufficient` ("On track this week") with at least three rewards on two different days on one planet. `summary` is the sentence about the child.

## Pet and missions

- `GET /children/:id` under `/api/v1` returns `child.pet`, initially null. `PUT /pet` takes `{ "pet": "cat" }` and returns `{ "status": "success", "pet": "cat" }`. Other choices are rabbit, dog and bird.
- The child does not mark a task (Mohammad, 2026-12-21). `POST .../tasks/:assignmentId/done` is only for a suggestion to the parent, which the child does not see (`forParent: true`, `content-add.md`). The parent confirms the child's task with `POST /children/:id/tasks/:assignmentId/observe`: "On their own" and "After a reminder" set `childDoneAt` and feed the pet, "Not yet" closes the task without a meal. A task with a `link` is done on its own when the child finishes that content, and `observe` answers 409.
- `GET /tasks` gives the tasks planned for the family's day first (`content-add.md`). Each row has `today`, `childDoneAt` or null, `task.arabicTitle`, `task.text: { en, ar }`, and `link: { planet, contentId, title } | null`. It returns the current day's `meals` even when filtering by week. `meals.total` is the number of tasks given that day and `meals.eaten` those done, so it follows what the content admin planned (Osama, 2026-12-23): 0 on a day with no tasks, and it can grow when a lesson gives a task. A task confirmed late is a meal of the day it was given. Changing pets preserves the receipts.
- `GET /children/:id/faith/lesson` and `/character/lesson` take `?open=<contentId>`: a linked task's Start opens its own lesson. An id the child cannot open is ignored.
- `POST /tasks/after-planet` takes `{ "domain": "arabic" }` (`arabic`, `quran`, `faith` or `character`) when the child finishes a lesson on that planet, and returns `{ "status": "success", "task": <a row of GET /tasks> }`. It returns the newest task of that domain the child still has to do, or gives a new one of that domain. `task` is null when no published task suits the child or three tasks are already open. Asking again returns the same task until it is done. With `lessonId` (optional, the lesson just finished) that lesson's own `mission` comes before all of these, once per child, and it does not count in the three open tasks (`content-add.md`). A finished lesson also gives a task of its own domain first, and any other suitable task when there is none; with an open task of that planet the child still has to do, it gives none.
- `GET /today` returns `done` on every plan item. Content needs completed Progress during the plan day. An ayah needs an accepted attempt for that surah and ayah that day. A teacher decision overrides the automated decision. The web app combines these flags with assignment status and child checkmarks for the dashboard count.

## Stories and letter questions

- `GET /content?childId=` adds `done` to every item: true when this child finished it, in this edition or an earlier one.
- A Future skills story needs its video before it is sent to review and published (`video_missing`), and `GET /planet-progress` counts only the Future skills stories that have one.
- A letter in `GET /arabic/items` can have `audioUrl` and up to 10 `questions: [{ code, prompt, audioUrl?, choices }]`, without their answers. `POST /arabic/questions/:code/answer` takes the same body and gives the same answer as `/arabic/meanings/:code/answer`.

## Planet progress

`GET /planet-progress` returns `progress.quran`, `progress.arabic`, `progress.character`, `progress.faith` and `progress.story`, each with numeric `completed` and `total`. Count age-appropriate published Character lessons in the `character` format, approved playable Faith lessons and stories by content lineage. Completing an earlier version counts once. A story belongs to Story even when its domain is Character. Zero available lessons gives zero counts. Quran counts the ayat of the level's plan, and Arabic the items of the level's stage: those finished, of all of them. So every planet reaches 100% exactly when the child finished what the content admin set for their level (and, for lessons and stories, their age band).

Of the stories, only those the Story planet opens are counted: Future skills with a video, also one uploaded in Add content.

Only the child's level is counted and opened (`docs/contracts/child-level.md`), and the answer has the level with its XP bar as `level`. `GET /faith/lesson` and `GET /character/lesson` open only a lesson of that level.

## Faith lessons

Content Admin uses the existing content creation and editing routes with `type: "lesson"`, `domain: "faith"`, normal metadata, competencies and the following material shape. Each bilingual value has nonempty `ar` and `en` strings.

```ts
type Words = { ar: string; en: string };
type Material = {
  format: "faith";
  title: Words;
  questions: Array<{
    code: string;
    prompt: Words;
    audioUrl?: string;
    choices: Array<{ code: string; label: Words }>;
    answer: string;
  }>;
};
```

Use 1?30 questions, 2?6 choices, distinct local codes of 1?30 letters, digits, underscores or hyphens, and an answer matching a choice code. Audio is an optional HTTPS URL. The existing reviewer approval and publication steps apply.

`GET /faith/lesson` returns `{ lesson: null }` or a lesson with `id`, bilingual `title` and `questions`. Questions have a lesson-specific opaque code, prompt, optional audio URL, choices and `answered` (true once answered right, false in a lesson played again), so a child goes on from there on any device. Each choice also provides `id`, `ar` and `en` for the existing web client. Only staff can read answer keys. The selected lesson stays current until finished or unavailable. New selections follow creation time and ID.

A lesson with a video also has `video: { durationSeconds }` (`null` without one), played from `GET /content/:id/media?childId=`. A question with `at` stops the video at that second; the others come after it. A lesson with only a video has no questions: `POST /children/:id/faith/lesson/complete` (and `/character/lesson/complete`) with `{ "lessonId": "<id>" }` finishes it once the video ended and returns `reward.xp`, given once. It answers 404 for a lesson that has questions or is not the child's to open.

`POST /faith/questions/:code/answer` takes `{ "clientAttemptId": "<uuid>", "choice": "a" }`. Use the returned question code. A successful response contains `attempt.correct` and `reward.xp`. The first correct answer per question earns 5 XP subject to the existing daily cap. Replaying the same UUID returns the recorded correctness and zero new XP. Changing its question or choice returns 409. An unknown choice returns 400. A question outside the current lesson returns 404. Every question must be answered correctly to complete the lesson. No extra generic activity XP is added.

## Character lessons (the Manners planet)

Content Admin creates them like Faith lessons, with `type: "lesson"`, `domain: "character"` and the same material shape, but `format: "character"`. The usual review and publication steps apply. The `character` format is refused on any other domain or type.

`GET /character/lesson` and `POST /character/questions/:code/answer` behave exactly like the Faith routes, with their own pinned lesson. Correct answers earn 5 XP each as `character_question`.

Both lesson routes also return `value`: the bilingual `name` of the lesson's first competency (for example `{ "ar": "اللطف", "en": "Kindness" }`), or `null` when it has none.
