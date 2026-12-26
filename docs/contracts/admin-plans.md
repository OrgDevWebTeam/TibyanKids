# Platform Admin plans and prices

- Code: `apps/api/src/billing/plans.js` (the plans, and the values they start with),
  `apps/api/src/billing/planSettings.js`, `apps/api/src/controllers/adminPlansController.js`,
  `apps/web/src/pages/admin/plans-page.tsx`.

What each plan is called, costs and includes. An admin can rename a plan, change its price, rename, add and
delete the lines of what it includes, and add and delete whole plans. The custom plan, which parents
build themselves, can be renamed, priced and hidden, but not deleted. The free plan can be renamed,
described and hidden. An admin also sets [what each plan allows](#limits).

## Routes

Platform Admin only, `Cache-Control: no-store`.

- `GET /api/v1/admin/plans`: `version`, `values`, `limits` (the lowest and highest of each value) and
  `currency`. Version 0 means that nothing was ever changed.
- `POST /api/v1/admin/plans`: `{ version, values }` with [the password](admin-reauthentication.md). Always all
  the values. All of them are saved or none. 409 `stale` when somebody saved since that `version`.

`values`, with money in US cents and discounts in percent:

- `free`: what a parent without a plan has: `name`, `tagline`, `hidden` (not shown to parents) and `items`. It has no
  price and cannot be deleted. It has `limits` too, and none until an admin sets them.
- `plans`: a list, in the order parents see. Each has `key` (null for a new plan: the API makes one, such as
  `plan_0a1b2c3d`), `name`, `tagline`, `monthlyCents`, `discount`, `hidden` and
  `items`. A plan that is left out is deleted.
- `items`: the lines of a plan, each `{ label, count, rule }`. `count` is null for a line without a number.
  `rule` (`children`, `oneToOne`, `groupSessions` or null) gives the line of that limit another name; its `count`
  is then the limit.
- `custom`: `name`, `hidden` and [what each thing costs](#custom-plan).
- `discounts`: `six_months` (custom only) and `yearly`.

Every text is `{ en, ar }`, and both are needed, except in a `tagline`. Two plans, or two lines of one plan, cannot
have the same English text.

The page changes each card where it stands. One bar, shown only when something changed, saves or undoes all of it
together, also added and deleted plans, with one password.

Each limit of a plan is a line on its card by itself, such as "Up to 5 children" or "90 minutes a day on each
planet". No limit is "Unlimited time on each planet", and 0 has no line. The free card says "unlimited" only about
the time. `levelUp` and `teacherReview` have a line while they are on. The `items` come after them. A line whose label is exactly one of the API's
`kinds` is written in the app's own words. Any other line is shown as "Printed books: 3".

Each changed value is one `plans.updated` audit event, with the value before and after, shortened to 200
characters. A plan that is added or deleted is one event.

## Who gets a change, and when

- **New purchases and changes of plan:** at once.
- **Families that have the plan:** the price at their next payment, the lines and [the limits](#limits) at once. A higher
  price is only taken when they were told at least 7 days before, in the app and by email. When it is too
  late for that, the old price is paid once more. For a yearly plan that is one more year.
- **A new name** is shown at once, also to families that have the plan. A receipt keeps the old one.
- **A deleted plan** is not sold or given to anybody. A family that has it keeps it as it was bought and it
  renews at that price, until the family or an admin changes it.
- **A hidden plan** is not sold. A family that has it keeps it and it renews. An admin can still give it.
  At least one plan must be sold.

## Discount

`discount` is percent off every payment of one plan, for as long as it is there. Parents see the full price crossed
out. The yearly discount comes off what is left. Taking it away is a higher price, so families are told first
(above). The custom plan has none. [Coupons](admin-coupons.md) are not part of a plan.

## Custom plan

A parent picks every part by itself and an admin prices every part by itself. All prices are for one child and one
month, and the parent picks the same for each child.

| Value                                                  | What it is                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| `childCents`                                           | A child's profile                                            |
| `planets.<planet>.planetCents`                         | The planet: `quran`, `arabic`, `faith`, `character`, `story` |
| `planets.<planet>.minutesCents`                        | Every 5 minutes a day on that planet                         |
| `oneToOneCents`, `groupCents`                          | One session                                                  |
| `reviewCents`, `levelUpCents`                          | Teacher review, and moving up in levels                      |
| `maxChildren`, `maxOneToOne`, `maxGroup`, `maxMinutes` | The most a parent can pick                                   |

The price is children × (profile + planets + minutes / 5 × their price + sessions + extras), less the discount for paying
longer. A plan needs a planet or a session. What was picked is also the limit, and a planet that was not picked is
closed. A custom plan bought before this keeps its price and what it had, until the family changes it.

## Limits

What a plan allows is in its `limits`, and the app keeps it for every family that has the plan, from the moment it
is saved (`apps/api/src/billing/planLimits.js`). null is no limit.

| Limit           | What it does                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `children`      | The family's children that are not archived.                                                   |
| `oneToOne`      | One-to-one sessions a month, for each child. In an old custom plan, for all children together. |
| `groupSessions` | Seats in group sessions that start in one month, where the family lives, for each child.       |
| `minutes`       | Minutes a day on each planet. A custom plan has its own for each planet; 0 is closed.          |
| `levelUp`       | false: the child stays on the level. A teacher can still set a first or a lower one.           |
| `teacherReview` | false: no recording goes to a teacher for review.                                              |

- **Nothing is taken away.** A family over a limit keeps its children, lessons and seats, and cannot add more: 409
  `plan_limit`.
- **Weekly lessons.** A booking is a lesson every week, so the first ones of a month take place and the rest are
  left out (`apps/api/src/teaching/planLessons.js`). They are in the booking's `notInPlan`, not in
  `cancelledDates`. A lesson that was cancelled does not count, so a later one takes its place. A smaller plan
  does not lower what a lesson was booked with, and lessons booked before a plan had a limit are never left
  out. A job works out this month and the next two every 10 minutes; a lesson within a day is not changed.
- **Planet time.** `GET` and `POST /api/v1/children/:id/planet-time/:planet` answer
  `{ limitMinutes, usedSeconds, over }`. The open planet sends the POST every 20 seconds and the API adds the
  time since the last one, up to 45 seconds. It is counted without a limit too, and kept, because Child growth shows it (`child-dashboard.md`). When the time is over the
  child finishes the step they are on, and the planet opens again the next day (the platform's time zone).
  The API then opens no new Quran, Arabic, Faith or Character lesson (409 `plan_limit`). The Story planet is
  closed by the app only: its stories are also read outside the planet.
- **A plan saved before there were limits** allows the children and the sessions that its lines say, and
  everything else without a limit.
