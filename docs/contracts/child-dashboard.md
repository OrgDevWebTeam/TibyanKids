# Child Dashboard API

Use `/api/v1/children/:id` as the prefix. The family's parent or the child's own QR login can use these routes. New learning and pet operations require an active child and active parental consent. Other families receive 404. A QR login requesting a sibling receives 403.

## Placement (FR-ONB-002)

Start or resume with `POST /placement` and `{ "track": "arabic" }` or the Quran track. After each choice, call the same route with the open assessment ID and the choice ID returned with that question.

```json
{
  "track": "arabic",
  "answer": { "assessmentId": "<placement.id>", "code": "<question.code>", "choice": "<choice.id>" }
}
```

Start returns 201. Saving or resuming returns 200. The existing open placement includes `savedAnswers: [{ code, choice }]` in question order. Saving again replaces that response only. The server does not grade partial answers. Final submission remains `POST /placement/:assessmentId/answers` with the full `answers` array. Completed placements reject further saves.

## Growth

Each domain in the growth answer also has `summary: { ar, en }`, or null before anything is assessed, and `evidenceBySource`: the number of pieces of evidence from each source.

## Pet and missions

- `GET /children/:id` under `/api/v1` returns `child.pet`, initially null. `PUT /pet` takes `{ "pet": "cat" }` and returns `{ "status": "success", "pet": "cat" }`. Other choices are rabbit, dog and bird.
- `POST /tasks/:assignmentId/done` needs no body. The 200 response contains `childDoneAt` (ISO timestamp) and `meals: { eaten, total }`. Retrying returns the original timestamp and meal count, even after another task. The parent's observation, status, XP and evidence remain independent.
- The first Done of a task the parent has not observed sends the parent one `task_done` notification (`childId`, `assignmentId`, the task's title in `details`). The parent's observation of that task marks it read. Once a day at 07:30 in the family's `timeZone`, a parent with `dailyReminder` on gets one `task_reminder` per child with open tasks the child has not marked Done.
- `GET /tasks` returns the current day's `meals` even when filtering assignments by week. Each row includes `childDoneAt` or null. Count one per assignment first marked Done during the learning day in `FAMILY_TIME_ZONE`. The display stops at three. Changing pets preserves the receipts.
- `POST /tasks/after-planet` takes `{ "domain": "arabic" }` (`arabic`, `quran`, `faith` or `character`) when the child finishes a lesson on that planet, and returns `{ "status": "success", "task": <a row of GET /tasks> }`. It returns the newest task of that domain the child still has to do, or gives a new one of that domain. `task` is null when no published task suits the child or three tasks are already open. Asking again returns the same task until it is done. A finished lesson also gives a task of its own domain first, and any other suitable task when there is none; with an open task of that planet the child still has to do, it gives none.
- `GET /today` returns `done` on every plan item. Content needs completed Progress during the plan day. An ayah needs an accepted attempt for that surah and ayah that day. A teacher decision overrides the automated decision. The web app combines these flags with assignment status and child checkmarks for the dashboard count.

## Stories, letter questions and placement material

- `GET /content?childId=` adds `done` to every item: true when this child finished it, in this edition or an earlier one.
- A Future skills story needs its video before it is published (`video_missing`), and `GET /planet-progress` counts only the Future skills stories that have one.
- A letter in `GET /arabic/items` can have `audioUrl` and up to 10 `questions: [{ code, prompt, audioUrl?, choices }]`, without their answers. `POST /arabic/questions/:code/answer` takes the same body and gives the same answer as `/arabic/meanings/:code/answer`.
- A placement question can have `passage: { ar, en }`, a text to read above the choices, and `audioUrl` (HTTPS).

## Planet progress

`GET /planet-progress` returns `progress.character`, `progress.faith` and `progress.story`, each with numeric `completed` and `total`. Count age-appropriate published Character lessons in the `character` format, approved playable Faith lessons and stories by content lineage. Completing an earlier version counts once. A story belongs to Story even when its domain is Character. Zero available lessons gives zero counts. Arabic and Quran retain their dedicated endpoints.

Of the stories, only those the Story planet opens are counted: Future skills with a video.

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

`GET /faith/lesson` returns `{ lesson: null }` or a lesson with `id`, bilingual `title` and `questions`. Questions have a lesson-specific opaque code, prompt, optional audio URL and choices. Each choice also provides `id`, `ar` and `en` for the existing web client. Only staff can read answer keys. The selected lesson stays current until finished or unavailable. New selections follow level, creation time and ID.

`POST /faith/questions/:code/answer` takes `{ "clientAttemptId": "<uuid>", "choice": "a" }`. Use the returned question code. A successful response contains `attempt.correct` and `reward.xp`. The first correct answer per question earns 5 XP subject to the existing daily cap. Replaying the same UUID returns the recorded correctness and zero new XP. Changing its question or choice returns 409. An unknown choice returns 400. A question outside the current lesson returns 404. Every question must be answered correctly to complete the lesson. No extra generic activity XP is added.

## Character lessons (the Manners planet)

Content Admin creates them like Faith lessons, with `type: "lesson"`, `domain: "character"` and the same material shape, but `format: "character"`. The usual review and publication steps apply. The `character` format is refused on any other domain or type.

`GET /character/lesson` and `POST /character/questions/:code/answer` behave exactly like the Faith routes, with their own pinned lesson. Correct answers earn 5 XP each as `character_question`.

Both lesson routes also return `value`: the bilingual `name` of the lesson's first competency (for example `{ "ar": "اللطف", "en": "Kindness" }`), or `null` when it has none.
