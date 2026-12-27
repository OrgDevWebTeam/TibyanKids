# Weekly report contract: minutes (v1.0)

- Owners: Mousa and Maya (the API), Osama (the weekly report screen, FE-12), Ola (the design).
- Status: proposed on 2026-12-13, for Qussai to agree.
- Code: `learningTime.js` and `learningTimeRules.js` in `apps/api/src/features/progress/services`, and `weeklyInsightController.js`.
- Only the fields added on that date are here. The rest of the report did not change.

## Reinforcement and recommended competencies

The weekly GET response keeps the existing titles, dates, duration and domain. Each
`insight.reinforcement[]` item has the following shape.

```ts
type Words = { en: string; ar: string };
type Reinforcement = Words & { detail: Words | null };
```

The detail records uncertainty at report generation time only when an uncertain recitation
had no teacher decision. It makes no claim about a mistake or ability, even with limited evidence.
Teacher decisions take precedence. Poor audio, suspected mistakes, notes and raw findings
are excluded. Older items without a stored detail return `null`. An empty list stays empty.

Each `insight.recommendedActions[]` item also includes
`competencies: Array<{ code: string; name: Words }>`. The API resolves active competencies
in the linked activity's order when the report is opened, including for older reports.
Missing and inactive links are skipped. Missing content or no active links yields `[]`.
The existing `domain` remains the activity's subject.

## What is new

`GET /api/v1/children/:id/insights/weekly` has two more things in `insight`:

```json
{
  "learningTime": {
    "totalMinutes": 90,
    "learningDays": 5,
    "averageMinutes": 18,
    "days": [{ "date": "2026-12-06", "minutes": 15 }]
  },
  "recommendedActions": [
    {
      "en": "Suggested family activity: Letters at home",
      "ar": "نشاط أسري مقترح: الحروف في البيت",
      "contentId": "665f1c2ab7e4d20012a3b4c5",
      "minutes": 5,
      "domain": "arabic",
      "competencies": []
    }
  ]
}
```

| Field            | Notes                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------- |
| `averageMinutes` | for "About 18 minutes a day". The total divided by `learningDays`; 0 when there is none |
| `learningDays`   | the days with at least one minute                                                       |
| `days`           | always 7, the first day of the week first                                               |
| `minutes`        | of the activity, or `null` when the content no longer exists                            |
| `domain`         | `faith`, `quran`, `arabic`, `character` or `future_skills`, or `null`. The app names it |

**Always write "about".** It is an estimate: the app does not time the child.

## The week's overview

`GET /api/v1/children/:id/insights/weekly/overview` gives what the page's cards show, for one calendar week
(`from` and `to`) or for the week that is not over yet when they are left out. It is worked out when it is
opened; the report above is still made once a week is finished, and gives the page its summary.
`/history` names the week that is not over in `current`.

| Field           | Notes                                                                                                                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `progress`      | each domain, Quran too, as in `GET /children/:id/status`; a week not over compares the same days                                                                                                                                       |
| `dailyActivity` | the seven days, and whether the child learned on each; `today` says which are still to come                                                                                                                                            |
| `tasks`         | the tasks given that week: `title` and `text` (`{ en, ar }`, what it says; either may be null), `forParent`, `story` (the story it came with and its notes for parents, or null, `story-package.md`) and `done`. "Not yet" is not done |
| `reviews`       | the recordings teachers decided on that week (with `attemptId`, `comment` and `voice`) and their notes after a lesson, the newest first                                                                                                |

It takes the place of `reinforcement` and `recommendedActions` on the page (25/12). The API still sends both.

## How the minutes are worked out

| What the child did           | Minutes                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------- |
| Recitations and Arabic steps | steps at most 5 minutes apart are one sitting: first to last, and 1 minute before |
| A finished lesson or story   | its `estimatedMinutes`                                                            |
| A family task the parent saw | its `estimatedMinutes`; "not observed" counts nothing                             |
| A finished placement test    | from start to finish, 15 at most                                                  |

## Decisions

1. **The average is over the days with learning,** not over 7. "18 minutes" goes next to "5 of 7 days".
2. **Nothing new is saved.** It is worked out when the report is opened, so older reports have it too.
3. **No timer in the app.** Following how long a child looks at a screen needs a privacy decision first.
4. **An active day in `dailyActivity` is any day with learning:** evidence, a finished or replayed lesson, a
   recitation, an Arabic step or a Faith answer.
5. **Live lessons with a teacher are not counted.**
