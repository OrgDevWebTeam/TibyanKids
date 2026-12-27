# Rewards contract (v1.1)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: proposed on 2026-12-13, for Qussai to agree. The numbers are for Mohammad to confirm.
- Code: `apps/api/src/features/progress/services/`, `apps/api/src/features/progress/models/RewardEvent.js`.

A child earns XP for finishing things, and has a level and a streak (FR-GAM-001, FR-GAM-002, SCR-C06).
The server works everything out. The app never sends points.

## Read the rewards

`GET /api/v1/children/:id/rewards`, for the parent and for the child's own login.

```json
{
  "status": "success",
  "rewards": {
    "xp": { "total": 240, "today": 35, "dailyLimit": 100 },
    "level": {
      "name": "intermediate",
      "xp": 120,
      "xpNeeded": 300,
      "complete": false,
      "waitingForTeacher": false,
      "last": false
    },
    "streak": { "current": 4, "longest": 9, "activeToday": true },
    "week": [{ "date": "2026-12-07", "active": false, "xp": 0 }]
  }
}
```

- `level` is the child's level and its XP bar (`docs/contracts/child-level.md`): 120 of the 300 XP of the level's tasks on every planet.
- `calendarWeek` uses the same daily entries for Monday through Sunday of this learning week.
- `week` is the last 7 days, oldest first. The last one is today.
- A new child is a beginner, with no XP and a streak of 0.
- `streak` and `week[].active` count only days with all of their tasks done (rule 4 below).

## The reward of one activity

These answers also have a `reward`, to show "+20 XP" at once:

| Route                                            | When                                               |
| ------------------------------------------------ | -------------------------------------------------- |
| `POST /children/:id/stories/:storyId/complete`   | always                                             |
| `POST /children/:id/quran-sessions/:id/attempts` | when the session became `completed`                |
| `POST /children/:id/recitation-attempts`         | with `record_again`, when it completed the session |
| `POST /children/:id/arabic/...` (the 3 stages)   | when a step was saved                              |
| `POST /children/:id/placement/:id/answers`       | when it finished a part of the test                |
| `POST /children/:id/placement/:id/readings/:id`  | when it finished a part of the test                |
| `POST .../tasks/:assignmentId/observe`           | always                                             |

```json
{
  "reward": {
    "xp": 20,
    "totalXp": 240,
    "level": "advanced",
    "levelUp": true,
    "levelXp": { "xp": 0, "xpNeeded": 300 },
    "streak": 4
  }
}
```

- `POST /children/:id/quran-sessions/:id/attempts` also has an `ayahReward` of the same shape when the
  ayah was `accepted`: the ayah's own XP. On the last ayah it comes beside `reward`, which is then the
  surah's only.
- `xp` is 0 when nothing new was earned: done before, or the day's limit is reached.
- `reward` is `null` when it could not be worked out. The activity is still saved, and the XP appears
  at the next `GET /rewards`. Show no XP then.

## What earns XP

| Finished                                                      | XP  | How often                                              |
| ------------------------------------------------------------- | --- | ------------------------------------------------------ |
| A Quran session (the surah is completed)                      | 20  | once a day for each surah                              |
| An ayah the checker accepted in a session                     | 10  | once for each ayah                                     |
| A story                                                       | 15  | once                                                   |
| A family task the parent saw (`independent` or `reminder`)    | 15  | once for each task                                     |
| A placement test, whatever the score                          | 10  | once for each track                                    |
| A correct Faith question                                      | 5   | once per lesson question, without additional lesson XP |
| An Arabic letter, word or meaning, the first time it is right | 5   | once for each item                                     |
| All of the day's tasks finished (`task_done`)                 | 0   | once a day, for the streak only                        |

At most **100 XP a day**. XP alone never moves the level: the level moves once its tasks are done and a teacher confirmed the Quran and Arabic level-ups (`child-level.md`).

## Errors

| Status | When                                   |
| ------ | -------------------------------------- |
| 400    | the child id is not an id              |
| 401    | not signed in                          |
| 403    | not a parent, or another child's login |
| 404    | no such child in this family           |

## Decisions

1. **XP never goes down** and nothing can be bought with it.
2. **A missed day only starts the streak again.** It takes no XP, and no message is sent about it. Please
   do not show words such as "you lost your streak".
3. **Today never breaks a streak.** It counts from the days before until the child finishes today's tasks.
4. **All of the day's tasks light it (Osama, 2026-12-23).** The tasks are those of `GET /tasks` given
   that day, as the content admin planned them. The day is lit once every one is done, also when a
   parent confirms it later; then it counts for the day it was given. "Not yet" is not done. A lesson,
   an ayah or a surah lights nothing by itself. A day with no tasks is passed over: it neither adds to
   the streak nor breaks it. A day with a planned task breaks it when the task is not done, also when
   the app was not opened. A day once lit stays lit. Before this, the first thing finished lit the day
   (17/12).
5. **What was done before this feature counts too,** on the day it was done.
6. **A day is the family's day** (`FAMILY_TIME_ZONE`), as in the daily summary.
7. **Children are never compared.** There is no ranking.

## Not in this version

Badges, and the admin's Reward Rules page. Both are in the CRS and wait for Mohammad.
