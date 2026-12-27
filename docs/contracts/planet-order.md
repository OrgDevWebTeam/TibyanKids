# Planet order contract (v1.2)

- Status: proposed on 2026-12-21, for Qussai to agree. No design from Ola yet.
- Code: `apps/api/src/features/content/services/planetOrder.js`, `apps/api/src/features/content/controllers/planetContentController.js`,
  `apps/api/src/features/content/models/PlanetOrder.js`; the page is `planets-content-page.tsx` in the web app.

The content admin's Planets Content page shows each planet with its content, in the order children get
it. Each planet has three levels: Beginner, Intermediate and Advanced. The admin drags an item to another
place, or a Faith or Manners lesson to another level or to the other planet.

| Route                                       | Who                               | Body                 | Answer        |
| ------------------------------------------- | --------------------------------- | -------------------- | ------------- |
| `GET /api/v1/content/planets`               | `content_admin`, `platform_admin` | none                 | `{ planets }` |
| `PUT /api/v1/content/planets/:planet/order` | `content_admin`, `platform_admin` | `{ "items": [...] }` | `{ items }`   |

- `planets` has `quran`, `faith`, `character` (the Manners planet) and `story`, each a list in order.
  A surah is `{ id, title, ayat }`; the others are published content:
  `{ id, contentId, code, title, ageBand, ageBands, level, levels }`. A story for several levels is in the
  list of each. `id` is the first version's, so a new version keeps
  its place; `contentId` is the published version.
- `items` is every `id` of the planet, each once. 409 when the planet's content has changed since: load
  it again. An unknown planet is 404. The Arabic planet's order is saved apart
  ([arabic-order.md](arabic-order.md)).
- An order is saved at once, with no review, and writes the audit event `planet_order.saved`.

## Tasks, and what waits for review (v1.1)

Mohammad, 2026-12-21: there is no Missions page any more. Under its lessons, each planet lists two more
things, both read from `GET /content` (all pages):

- **Tasks:** `type=task&status=published`, on the planet of their `domain`. `future_skills` is the Story
  planet. Edit opens Edit task (`/admin/tasks/edit`), or the story for a story's task.
- **Waiting for review:** `statuses=in_review,approved`, so an item is on its planet from the moment it is
  sent. A waiting story stands for its own task; its second task is on that task's planet.

Neither has an order to change. What waits is listed on its level. Tasks have a section of their own after
the levels, since a task belongs to days; each shows its age bands and its level. A task on
no planet (`domain: null`) is a **family task**: something suggested to the parents, with a card of its own after
the planets. Children do not see it. Tasks are made in Add content.

## Dragging tasks

- **Order:** `GET /content/planets` also gives `tasks`, every published task as `{ id, contentId, linked }`
  in one order for them all. `PUT /content/planets/tasks/order` takes the tasks of one planet, or the family
  tasks, in their new order; the others keep their places. Children get a day's tasks in this order.
- **Another planet:** the page makes a new version with the new `domain` and sends it to review at once; children keep the published one until it is approved. A task that
  cannot go as it is, such as an older one with no day, opens in Edit task with its new place chosen.
- A family task stays a family task, and no task becomes one: they are two kinds of content.
- A story's task, and a task a lesson or story completes, stay on that content's planet.

## Levels, and lessons that stay (v1.2)

Mohammad, 2026-12-21: what is created on Faith, Manners or Story is a lesson of one level, for the age band
it shows, and it stays until the content admin removes it.

- **Order:** ordering one level sends the planet's whole order; the other levels keep their places.
- **Create:** "Create a lesson" and "Create a story" on a level open the form with that level chosen.
- **Stories have a level.** Building a Story asks for it, and a Story planet story without one cannot go to
  review or be published (`level_missing`): children only get the stories of their level. Older stories
  without one are listed under "No level yet".
- **Change of level:** opens Edit planet content with the new level; a reviewer approves it, as any change.
- **Remove:** `DELETE /content/:id` (content staff) archives the published version, with any newer version
  still in progress, and for a story its own tasks. Children's progress and XP stay.
- **Played again:** a child who has finished every lesson of their level gets them again, the one played
  longest ago first; a new lesson comes before them. A repeat gives no XP and saves no answers.
  `Progress.replayedAt` holds when it was last finished.
- **Quran and Arabic:** each Quran level shows its plan, and each Arabic level all its items. A Quran level without one shows the surahs, in the order
  those levels share.

## What follows the order

- **Faith and Manners:** the child's next lesson is the first one, for their age and level, that they have
  not finished; after the last one, they play them again (see above). A lesson already opened stays open until it is finished.
- **Story:** the child's list of stories, so the Story planet opens the first one not finished.
- **Quran:** the surahs of a level without a plan. Only whole surahs move, never their ayat. The next lesson
  is the first ayat of the order the child has not finished in a lesson, so nothing is skipped or repeated.
  A level with a plan practises only its plan's surah.
- Content published later comes after everything in the saved order. A planet nobody arranged keeps the
  order it had: oldest first for Faith and Manners, newest first for stories.

## Moving a lesson to the other planet

Only between Faith and Manners, whose lessons are the same kind. A surah, an Arabic item and a story each
need their own planet's player, so they stay.

The page opens the lesson in Edit planet content with the new planet's card to fill in. "Send to review"
makes a new version with the new `domain` and `null` for the old card (`PATCH /content/:id` takes `null` for
`faith` and `manners`). Children keep the published version on its planet until the new one is approved and
published.
