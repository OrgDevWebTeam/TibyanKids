# Family Loop (FR-FAM-001 to FR-FAM-004, API-005)

Date: 2026-11-18
Status: working. A completed lesson or story assigns a home task, a parent records what they saw, the child can reflect, and the observation becomes light evidence in the Growth Map.

## What it is

The Family Loop connects learning to real life. After a child finishes a lesson or a story, the family gets a small task to practise at home. The parent watches and says what happened. The child says how it felt. The parent's observation counts as weak evidence for the competencies the task trains.

| CRS requirement | What it says                                                                 | Where it is built                                                                                                                               |
| --------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-FAM-001      | A lesson or story can assign a family task linked to a competency            | `assignTask`, `assignTaskForProgress`, and the hook in `Progress.js`                                                                            |
| FR-FAM-002      | A parent records independent, after a reminder, or not observed, with a note | `ParentObservation`, `observeTask`, `POST .../observe`                                                                                          |
| FR-FAM-003      | A child submits a simple reflection                                          | `ChildReflection`, `reflectOnTask`, `POST .../reflect`                                                                                          |
| FR-FAM-004      | Task evidence updates the Growth Map, and one observation is never proof     | `recordObservationEvidence`, weight 0.3, the level cap in `growthRules.js`                                                                      |
| API-005         | Family task endpoints, idempotent observation and reflection                 | `src/features/tasks/controllers/taskController.js`, `src/features/tasks/routes/taskRoutes.js`, `src/features/children/routes/childrenRoutes.js` |

## The three records

| Entity              | Purpose                                           | Key fields                                                                                             | Written by                             |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `TaskAssignment`    | A task given to one child                         | family, child, task (a `Content` of type `task`), source progress, reason, expiry date, completed date | The system                             |
| `ParentObservation` | What the parent saw. A fact, never edited         | assignment, status, note (500 characters at most), `clientObservationId`, who saved it                 | The parent                             |
| `ChildReflection`   | How the child felt. Fixed choices, never evidence | assignment, choice                                                                                     | The child, through the parent's device |

There is no stored status on an assignment. It is worked out from its dates: **completed** (observed), **expired** (its 7 days passed without an observation) or **pending**. A story's own task never expires: it is shown for as long as its story is published and active (`src/features/tasks/services/storyTasks.js`).

## How it works

1. A `Progress` record for a lesson or story becomes `completed`. A parent completes a story with `POST /children/:id/stories/:storyId/complete` (see `story-tasks.md`).
2. The hook records the growth evidence first (FR-GRW-002), then asks the task service for a task. The task is chosen after the evidence, so it can use the updated Growth Map.
3. A story whose package is published gives the task that package links to, with the reason `RULE_STORY_LINK` (see `story-tasks.md`). Anything else, or a link that cannot be used, gets the task that `selectTask` (ADR-0008) chooses from the published, age-eligible ones, with its own `reasonRule`.
4. The parent sees the task with `GET /children/:id/tasks` and later submits an observation.
5. The observation, the completed date and the evidence are saved **in one transaction**: all of it, or none of it.
6. The child can then pick a reflection.

A **suggestion for the parent** (`forParent`) is a family task on no planet. It lasts until the family's day ends. The parent marks it done, which records nothing about the child: no observation, evidence, XP or meal.

## The rules

All numbers are in `FAMILY_LOOP_RULES` in `src/features/tasks/services/familyLoopRules.js`. The CRS gives no numbers, so these are the project's chosen starting rules.

| Rule                        | Value                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Task lifetime               | 7 days from the day it is assigned. A story's own task: as long as the story is live                                  |
| Open tasks per child        | At most 3 (a fourth is not assigned until one is done or expired). A story's own task is given anyway and not counted |
| Note length                 | At most 500 characters                                                                                                |
| Content that triggers one   | Lessons and stories only                                                                                              |
| Task from a story           | A story with a published package gives its own task (`RULE_STORY_LINK`). A child gets it once per story               |
| Observation to evidence     | `independent` is `met`. `reminder` is `partly_met`. `not_observed` is **no evidence**                                 |
| Evidence weight             | 0.3, the lightest source (assessment 0.8, activity 0.5)                                                               |
| Growth level to task status | Level 4 or 5 is `achieved`, level 3 `practising`, below that `needs_practice`                                         |
| Reflection choices          | `enjoyed_it`, `proud`, `want_more`, `was_hard`, `not_sure`                                                            |

"Not observed" is deliberately not evidence. A parent who could not watch has not shown that the child failed.

## The endpoints

All of them are for a signed-in **parent** and work on that parent's own children. Another family's child or task gives 404 and is written to the audit log as `access.denied`.

Every action exists on two paths that behave the same, because both end in the same service functions:

| Action               | Under the child (the child is in the URL)        | CRS paths (API-005)                 |
| -------------------- | ------------------------------------------------ | ----------------------------------- |
| List a child's tasks | `GET /children/:id/tasks`                        | `GET /tasks?childId=...`            |
| Observe a task       | `POST /children/:id/tasks/:assignmentId/observe` | `POST /tasks/:assignmentId/observe` |
| Reflect on a task    | `POST /children/:id/tasks/:assignmentId/reflect` | `POST /tasks/:assignmentId/reflect` |
| Finish a suggestion  | `POST /children/:id/tasks/:assignmentId/done`    | none                                |

On the CRS paths the child is worked out from the task itself, and only if that task belongs to the parent's family. `GET /tasks` requires `childId` and accepts an optional `week` parameter.

### List: `GET /api/v1/children/:id/tasks` or `GET /api/v1/tasks?childId=...`

The child's tasks, newest first (the last 50 by default).

#### Optional weekly filtering

Both task-list endpoints support an optional `week` query parameter in YYYY-MM-DD format.

- `GET /api/v1/children/:id/tasks?week=2026-12-06`
- `GET /api/v1/tasks?childId=<childId>&week=2026-12-06`

The supplied date is normalized to its calendar week.

- Week boundaries use the configured family timezone.
- Filtering is based on `assignedAt`.
- The start boundary is inclusive and the end is exclusive.
- Invalid dates return 400.
- Family ownership restrictions remain unchanged.
- Weeks without assignments return an empty list.
- Without `week`, the latest 50 assignments are returned.

```json
{
  "status": "success",
  "count": 1,
  "tasks": [
    {
      "id": "...",
      "status": "pending",
      "assignedAt": "...",
      "expiresAt": "...",
      "completedAt": null,
      "reasonRule": "RULE_NOT_ASSESSED",
      "task": {
        "id": "...",
        "title": "...",
        "description": "...",
        "estimatedMinutes": 5,
        "domain": "quran",
        "level": 1
      },
      "observation": null,
      "reflection": null
    }
  ]
}
```

### Observe: `POST .../tasks/:assignmentId/observe`

```json
{ "status": "independent", "note": "Did it alone", "clientObservationId": "phone-1234" }
```

Only `status` is required. Any other field is refused with 400, so a client can never choose the child, the family, the result or the weight. Answers `201` with `{ duplicate: false, observation, evidenceRecorded }`. Sending the same `clientObservationId` again answers `200` with `duplicate: true` and saves nothing more.

### Reflect: `POST .../tasks/:assignmentId/reflect`

```json
{ "choice": "proud" }
```

Answers `201` with `{ duplicate: false, reflection }`. Sending the same choice again is a safe retry: it answers `200` with `duplicate: true` and the first reflection. A different choice for the same task is refused with 409.

### Errors

| Status | When                                                                                          |
| ------ | --------------------------------------------------------------------------------------------- |
| 400    | Invalid input: unknown status or choice, a note over 500 characters, an extra field, a bad id |
| 401    | Not signed in                                                                                 |
| 403    | Not a parent                                                                                  |
| 404    | The child or the task does not exist, or belongs to another family (the same answer)          |
| 409    | The task was already observed, has a different reflection already, or has expired             |

## Security and privacy

- **Family scoping (SEC-002).** A task is found only with the child and the family of the request. The test suite proves that another family cannot read, observe or reflect on it.
- **Sensitive free text.** The parent's note is the only free text. It is limited to 500 characters and trimmed. The child's reflection has no free text at all.
- **Evidence is a fact.** Observations and reflections cannot be edited after they are saved.
- **Nothing is half-saved.** If recording the evidence fails, the observation is not saved either.
- **Never blocks the lesson.** If assigning a task fails, the progress is still saved and the failure is logged with ids only.

## Where it differs from the CRS

- **Who submits (API-005).** The CRS names Child and Parent. No child sign-in exists, so for now only the parent calls these endpoints, including for the reflection. When child sign-in exists, the child's own token can be allowed on the reflection endpoint.

The CRS paths (`/tasks`, `/tasks/{id}/observe`, `/tasks/{id}/reflect`) and the idempotent observation and reflection that API-005 asks for are both built.

## Files and tests

Files: `src/features/tasks/services/familyLoopRules.js`, `src/features/tasks/services/taskService.js`, `src/features/tasks/models/TaskAssignment.js`, `src/features/children/models/ParentObservation.js`, `src/features/children/models/ChildReflection.js`, `src/features/tasks/validation/taskValidation.js`, `src/features/tasks/controllers/taskController.js`, `src/features/tasks/routes/taskRoutes.js`, `src/shared/database/inTransaction.js`, and the evidence function `recordObservationEvidence` in `src/features/progress/services/growthService.js`.

Tests: `tests/features/tasks/familyLoopRules.test.js`, `tests/features/tasks/taskService.test.js`, `tests/features/tasks/autoAssign.test.js`, `tests/features/tasks/familyLoop.test.js`, `tests/features/children/observationEvidence.test.js`, `tests/features/tasks/task-validation.test.js`, `tests/features/tasks/tasks.test.js`, `tests/features/tasks/tasks-crs-paths.test.js`.

The story packages that link a story to its task, and the endpoint that completes a story, are described in `story-tasks.md`.

## Not built yet

- A child's own sign-in, so a child cannot yet send a reflection themselves.
- A task's instructions and parent prompt fields (see `data-dictionary.md`).
- A teacher's view of observations.
- Analytics events for the loop (`family_task_assigned`, `parent_observation_recorded`) are defined in `analytics-events.md` but nothing sends them yet.
- Export and deletion of observations and reflections (SEC-015).
