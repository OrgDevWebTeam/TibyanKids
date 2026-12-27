# Child level contract (v2.0)

- Owners: Osama (the API and the screens). Decisions: Osama, 17/12.
- Code: `apps/api/src/features/progress/services/childLevel.js`, `apps/api/src/features/content/services/contentLevels.js`,
  `apps/api/src/features/content/services/planetCatalog.js`.
- CRS: FR-ONB-001 (starting levels), FR-CMS-003 (content has a level), FR-GRW-003, FR-GAM-001.

A child has **one level on every planet**, for every age band. The levels are Qusai's checker levels,
by name: `beginner`, `intermediate`, `advanced`. The content's `level` uses the same names.

## The rules

1. **The first level comes from the placement tests:** the lower of the Quran and Arabic levels
   (`quranLevel`, `arabicLevel`, 0 to 5; the tests give 0, 2 or 4), read as names: 0-1 beginner, 2-3 intermediate, 4-5
   advanced. There are no other placement questions. Before either test, the child is a beginner.
   A family whose plan has no placement test ([limits](admin-plans.md#limits)) starts as a beginner on both tracks.
2. **The level's tasks are what the admins set for it:**
   - Quran: the ayat of the days of the Content admin's plan of the level
     (`/content/quran-plans/:level`); without a plan, the prototype's 25 ayat. The child recites
     them one after the other (`docs/contracts/quran-lessons.md`).
   - Arabic: every item of the level's stage ([arabic-order.md](arabic-order.md)): beginner
     letters, intermediate words, advanced sentences. The Arabic planet and the day's Arabic task use
     this stage (Mohammad, 2026-12-21), also when the Arabic test alone gave a higher level: a
     beginner starts with the letters. Once every item of the level is finished, a child
     whose `arabicLevel` is higher goes on to the next stage (`src/features/progress/services/arabicStage.js`).
   - Faith and Character: the lessons published at the level, for the child's age band.
   - Stories (Future Skills videos): those published at the level, for the child's age band.
     A track (Quran or Arabic) not tested yet is left out, when the plan has the test.
3. **The XP bar:** its end (`xpNeeded`) is the XP of all those tasks: an ayah 10, an Arabic item 5, a
   lesson 5 for each question, a story 15. Each task adds its XP when done (`xp`), so the bar is full
   exactly when the level's tasks are done. It is the level's own count, without the day's limit of
   100 XP.
4. **Who confirms:** the lessons and stories need nobody. A teacher confirms the Quran and Arabic
   level-ups (`/teacher/.../level-up`, BE-16: the AI never promotes). A parent confirms family tasks
   (an observation), never a level. Once the Quran or the Arabic level is set, a parent's change of
   it (`PATCH /children/:id`) is refused with 409 (Mousa, 2026-12-27; the Quran one already was).
5. **Moving up:** once the bar is full, `waitingForTeacher` is true until the teacher has moved both
   tracks past the level; then the next read of the level (planets, rewards, a reward after a task)
   moves the child up by itself. A child with no placed track (no placement test yet) has nothing a
   teacher confirmed, so stays waiting until a teacher sets the level
   (`PATCH /teacher/children/:childId/level`), Mousa, 2026-12-27. A Quran track already past the level counts all its tasks
   as done; the Arabic items are counted as the child finishes them.
6. **A level with nothing to do is never done:** the child waits there for the Content admin.
7. **Advanced is the last.** A later placement test never takes a child back once they moved up.
8. **Older numbers:** content saved with a number (1 to 5) is read as its name (1 beginner, 2-3
   intermediate, 4-5 advanced). The API still accepts a number when content is written, and
   `apps/api/scripts/migrate-content-levels.js` names the older ones in the database (contents and
   competencies' `levels`). Run it once, after a backup.

A plan can keep the child on the level ([limits](admin-plans.md#limits)): the lessons are played again, and a teacher cannot
set a higher level (409 `plan_limit`).

## The level

`GET /children/:id/planet-progress` and `GET /children/:id/rewards` give it as `level`:

```json
{
  "name": "intermediate",
  "xp": 120,
  "xpNeeded": 300,
  "complete": false,
  "waitingForTeacher": false,
  "last": false,
  "from": "beginner"
}
```

- `from`: only when this read moved the child up, from that level.

A reward after an activity (`docs/contracts/rewards.md`) has `level` (the name), `levelUp` (this
activity finished the level before) and `levelXp: { xp, xpNeeded }`.

`GET /content?childId=` with `type=story`, or `domain` of `faith`, `character` or `future_skills`, lists
only the child's level.
