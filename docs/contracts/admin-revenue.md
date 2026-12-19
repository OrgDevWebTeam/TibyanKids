# Platform Admin revenue

- Code: `apps/api/src/billing/revenue.js` (the numbers), `apps/api/src/billing/revenuePeriods.js` (the
  dates), `apps/api/src/controllers/adminRevenueController.js`,
  `apps/web/src/pages/admin/revenue-page.tsx` and `revenue-chart.tsx`.

What the platform received, from its own payment records ([subscription.md](subscription.md)), to read
only. Nothing is estimated from prices or plans.

## The numbers

| Card                  | What it is                                                                              |
| --------------------- | --------------------------------------------------------------------------------------- |
| **Total revenue**     | Payments received, on the day each was received, less refunds, on the day each was made |
| **New users**         | Parents who verified their email in the period: "Profile activated" in Subscriptions    |
| **Subscribed users**  | Parents whose first payment ever was received in the period. Each is counted once       |
| **Payments received** | Payments received in the period, also when they were refunded later                     |

- **Only real money.** A payment counts when PayPal confirmed it and it was made in PayPal's live mode.
  Pending, failed, `mock` and `sandbox` payments never count. A repeated message from PayPal does not
  count twice, because it changes the same payment.
- **Trials and overdue plans** have paid nothing yet, so they are not subscribed users.
- **A deleted parent** is no longer on their payments. The money stays in the total, and they are no
  longer in the two counts of people.

### New in the payment record

Two things were not recorded before, and both are needed here. Neither changes how money moves.

- `mode`: `PAYPAL_MODE` when the payment was made. A payment from before this has none, and nobody can
  tell if it was real: it is **not counted**, and the page says how many there are.
- `refunds`: the amount and PayPal's own time of each refund. An earlier refund has no date, so it
  counts when its payment was last changed.

## Beside Subscriptions and the Dashboard

New users and Subscriptions use the same definition. **Subscribed users and "on a plan" are different
questions** and need not match: the first is who ever paid, also if they cancelled since; the second is
who has a plan now, with trials and overdue plans. The Dashboard shows no revenue.

## Currency

- The page shows the platform's billing currency, `CURRENCY` in `apps/api/src/billing/plans.js`: US
  dollars today. Changing it there changes this page.
- Each payment counts in the currency it was made in. Currencies are never added or converted. Those in
  another one are in no number on the page, and a note says how many there are and what they come to.
- Amounts are whole numbers of the currency's smallest unit (cents; fils, 1,000 to a dinar), added
  exactly. **Nothing is rounded:** the decimals show when an amount is not whole.

## Dates

Every day is the platform's ([settings](admin-settings.md)), worked out on the server.

- **All time** starts on the opening day. No setting holds it, so it is the first day a parent was
  activated or a payment received.
- **This week, month and year** run from their first day to today. Weeks start on **Monday**
  (`WEEK_STARTS_ON`, the one place for the whole platform).
- **Chosen dates** include both days, end today at the latest, and are at most ten years.

### Compared with

| Period                     | With                                                                |
| -------------------------- | ------------------------------------------------------------------- |
| This week                  | The same days of last week                                          |
| This month                 | The same dates of last month, up to its last day when it is shorter |
| This year                  | The same dates of last year                                         |
| Chosen dates, whole months | As many whole months before                                         |
| Chosen dates, any others   | As many days before                                                 |
| All time                   | Nothing                                                             |

The share comes from unrounded numbers. There is none when the number before is zero or less, or when
the platform was not open for all of the time before.

### The chart

By day up to 31 days, by week up to 182, else by month. This year is always by month. All time is too,
once there are two months of it. Weeks are seven days from the first day shown. Groups are cut to the
dates, and none is left out. The points always add up to the total.

A week or month that goes on after today has a dashed line and a hollow point. In Arabic time runs from
right to left, as on the parent's Growth page.

## Route

`GET /api/v1/admin/revenue`, Platform Admin only, `Cache-Control: no-store`. With `?period=all` (the
default), `week`, `month` or `year`, or with `?from=2026-09-01&to=2026-11-30`. Anything else is a 400.

```json
{
  "status": "success",
  "period": "week",
  "range": { "from": "2026-11-30", "to": "2026-12-06" },
  "today": "2026-12-06",
  "timeZone": "Asia/Amman",
  "currency": "USD",
  "openedOn": "2026-02-01",
  "values": { "revenue": 730050, "newUsers": 187, "subscribedUsers": 83, "payments": 594 },
  "comparison": {
    "from": "2026-11-23",
    "to": "2026-11-29",
    "label": "week",
    "values": { "revenue": 688726, "newUsers": 180, "subscribedUsers": 80, "payments": 566 }
  },
  "grouping": "day",
  "points": [{ "from": "2026-11-30", "to": "2026-11-30", "amount": 94000 }],
  "lastIsOpen": false,
  "empty": false,
  "hasRevenue": true,
  "otherCurrencies": [{ "currency": "JOD", "payments": 2, "amount": 18625 }],
  "unknownPayments": 0
}
```

`comparison` is `null` for all time, and its `values` are `null` when the time before is not complete.
`empty` means no payment and no refund in the currency shown.

The answer holds totals only: no name, email, family or PayPal id. It is worked out on each request and
read at one moment, so it is always current and its numbers agree. With 50,000 payments it takes under
a second on a laptop, so no index and no cache were added.

## To approve

1. The four definitions, and Monday as the first day of the week.
2. Leaving out payments that have no mode.
3. What "Profile activated" means after an account recovery: a recovered parent verifies a new email, and
   would count as new on that day. Recovery is not in use yet.
4. A designer's review: the versions that were not designed (a fall, no change, a negative day, This
   year, the note about other currencies, and each state in the other theme and in Arabic).
