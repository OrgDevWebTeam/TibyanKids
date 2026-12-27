# Platform Admin revenue

- Code: `apps/api/src/features/billing/services/revenue.js` (the numbers), `apps/api/src/features/billing/services/revenuePeriods.js` (the
  dates), `apps/api/src/features/admin/controllers/adminRevenueController.js`,
  `apps/web/src/features/admin/pages/revenue-page.tsx` and `revenue-chart.tsx`.

What the platform received, from its own payment records ([subscription.md](subscription.md)). Nothing is estimated from prices or plans.

## The numbers

| Card                  | What it is                                                                              |
| --------------------- | --------------------------------------------------------------------------------------- |
| **Total revenue**     | Payments received, on the day each was received, less refunds, on the day each was made |
| **New users**         | Parents who verified their email in the period: "Profile activated" in Subscriptions    |
| **Subscribed users**  | Parents whose first payment ever was received in the period. Each is counted once       |
| **Payments received** | Payments received in the period, also when they were refunded later                     |

- **Real money and test payments never mix.** Where `PAYPAL_MODE` is `live` (or `off`), only payments
  made in live mode count. Where it is `mock` or `sandbox`, only test payments count, `test` is `true`
  and the page says that they are not real money. Production never runs in a test mode.
- **Coupons:** only what was charged counts. A payment of 0, which a coupon covered, is not a payment received
  and does not make its parent a subscribed user. `coupons` says what they took off: `{ payments, free, off, charged }`.
- Pending and failed payments never count. A repeated message from PayPal does not count twice, because
  it changes the same payment.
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

- The page shows the platform's billing currency, `CURRENCY` in `apps/api/src/features/billing/services/plans.js`: US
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
  "test": false,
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

This answer holds totals only: no name, email, family or PayPal id. It is worked out on each request and
read at one moment, so it is always current and its numbers agree. With 50,000 payments it takes under
a second on a laptop, so no index and no cache were added.

### The payments behind it

`GET /api/v1/admin/revenue/payments?from=&to=&page=`, for the days of `range` above. Ten to a page, the
last first. Every payment is one line on the day it was received, and every refund one line below zero
on the day it was made, so the lines of a range add up to its revenue.

```json
{
  "status": "success",
  "timeZone": "Asia/Amman",
  "currency": "USD",
  "items": [
    {
      "id": "...",
      "at": "2026-12-05T10:00:00.000Z",
      "type": "start",
      "amount": 1900,
      "plan": "family",
      "receipt": "TK-2026-000012",
      "paidWith": "Visa •••• 1234",
      "customer": "Huda Khalil"
    }
  ],
  "total": 1,
  "page": 1,
  "pages": 1,
  "limit": 10
}
```

`type` is `start`, `renewal`, `upgrade`, `switch`, `due`, `resume` or `refund`. `customer` is null when the
family deleted its account. No email, id, or key of PayPal is sent.

A payment also has `refund`: `{ paymentId, left, refunded, waiting }` in cents. `left` is what can be given back
here, `waiting` a refund that PayPal has not finished.

### Refunds

`POST /api/v1/admin/revenue/payments/:id/refund` with `{ amountCents, refundedCents }` and
[the password](admin-reauthentication.md). Code: `apps/api/src/features/billing/services/refunds.js`. The answer has `refund`: `done` or
`waiting`.

- It works for every way to pay (card and PayPal): PayPal returns the money to where it came from.
- All or a part, and more than once, until nothing is left. `refundedCents` is what the admin saw as refunded.
- **Never twice.** The refund is saved with its own key before PayPal is asked. With no answer, only the same amount
  can go on, with the same key. After three hours it is only tried again when PayPal says that nothing was refunded.
- Only with the account in use: a payment of another mode, or from before it, is `not_refundable`.
- The plan stays as it is. An admin ends it in Subscriptions.
- The parent gets `payment_refunded` in the app and an email, also for a refund made on PayPal's site. A payment that
  the bank took back (a chargeback) lowers the revenue without them.
- **Audit:** `payment.refunded`, with what was refunded before and after.

| Status | `error`           | When                                                      |
| ------ | ----------------- | --------------------------------------------------------- |
| 400    | `too_much`        | More than what is left                                    |
| 409    | `stale`           | Refunded meanwhile                                        |
| 409    | `not_refundable`  | Not paid, all refunded, or not by the account in use      |
| 409    | `refund_waiting`  | A refund of another amount is not finished                |
| 409    | `refund_check`    | No answer for three hours: look on PayPal's site          |
| 409    | `refund_too_late` | PayPal says that the payment is too old                   |
| 409    | `refund_no_funds` | Not enough money in the PayPal account                    |
| 409    | `refund_refused`  | PayPal said no                                            |
| 502    | `refund_unclear`  | PayPal did not answer: the same refund can be asked again |

## Before real payments

The API refuses to start with a wrong mix of these ([DEPLOYMENT.md](../DEPLOYMENT.md), step 7):
`PAYPAL_MODE=live` in production only, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, and `PAYPAL_WEBHOOK_ID`.
Without PayPal's messages (the webhook), refunds made in PayPal would never reach this page.

## To approve

1. The four definitions, and Monday as the first day of the week.
2. Leaving out payments that have no mode.
3. A parent counts as new once, when they first verified an email. A changed or recovered email does not
   count them again.
4. A designer's review: the versions that were not designed (a fall, no change, a negative day, This
   year, the note about other currencies, and each state in the other theme and in Arabic).
