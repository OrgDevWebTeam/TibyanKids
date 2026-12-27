# Platform Admin subscriptions

- Code: `apps/api/src/features/billing/services/accountTypes.js` (the definitions, which Revenue will use too),
  `apps/api/src/features/admin/controllers/adminSubscriptionsController.js`,
  `apps/web/src/features/admin/pages/subscriptions-page.tsx`.

Who is on which plan, and changing or cancelling one parent's plan. It uses the plans and payments of
[subscription.md](subscription.md). It never takes a payment or gives one back. What the plans cost is in
[admin-plans.md](admin-plans.md).

**It lists parents only.** There are no child rows, names or counts in the API, the page or here.

## Definitions

- **Account:** one parent (`role: "parent"`), also one who is suspended or has not verified their
  email, as in Customers. Staff are not accounts. A deleted parent is gone. The platform does not mark
  test accounts, so they are counted.
- **Account type:** the plan the account has now: `free`, the key of a plan (`starter`, `family`, `family_plus`, or one an admin added) or
  `custom`. A plan belongs to the family and a family has one parent, so each account has one type.
- **On a plan:** any type but free. Free and on a plan together are always all accounts. It is not
  called "paid", because a trial and an overdue plan are in it.
- **Paying** (`paying`): on a plan, and money came in for the time that is open now. A free trial, a plan an admin
  gave, a plan a coupon of 100% made free, an overdue plan and a payment that was given back are not paying. Test
  payments never count beside real ones (`apps/api/src/features/billing/services/payers.js`).
- **Payment activated** (`activated`: `at`, `coupon`): the day the plan was activated: the last payment
  that started a plan, or, after a free trial, the first payment. A renewal or a change of plan does
  not move it. A payment of 0, which a coupon of 100% covered, counts here too, and the page says which
  coupon did it. `paymentStartedAt` is the first payment of that plan that took money, so it is null
  until the next month is paid. Both are null for a free or paused account and during a free trial. The day is in the
  platform's time zone.

| Subscription                    | Type     | `state`     |
| ------------------------------- | -------- | ----------- |
| None, or ended                  | free     | null        |
| Active                          | its plan | `active`    |
| Free trial                      | its plan | `trialing`  |
| A payment failed, being retried | its plan | `past_due`  |
| Cancelled, paid time left       | its plan | `cancelled` |
| Cancelled, paid time over       | free     | null        |
| Given by an admin, still open   | its plan | `granted`   |
| Given by an admin, over         | free     | null        |
| Paused                          | free     | `paused`    |

These follow the parent's own page and the billing job: a paused plan has no payments and no lessons.
A plan given by an admin is on a plan and pays `$0`. Who has paid is another question, and Revenue answers it from the
payments themselves.

## Amounts and payers

- **Pays** is what one payment takes, as it was agreed when the plan was bought
  (`subscription.plan.priceCents`), for its own period: a month, 6 months or a year. A later change of
  the prices does not change it, and a yearly amount is never shown as a monthly one.
- Amounts are whole numbers of the currency's smallest unit. The page shows decimals only when the
  amount is not whole, and knows how many each currency has, such as three for the dinar.
- The platform sells in **US dollars** only, so free is `$0`.
- A missing amount is `null` and shown as unavailable.
- **Paid by** is `method`, what the next payment is taken from: `provider` (`card` or
  `paypal`), the card's `brand`, and `label` as it was saved: `Visa •••• 1234`, or
  `sa•••@example.com` for PayPal. The platform never has a full card number. A plan with no saved
  account has no known method: `null`.
- `payer` is the name in the billing details, else the parent's. The page shows it only when it is not
  the parent's own name.
- `nextPayment` (`at`, `amount`, `currency`) is what is taken next, after its coupon: null when nothing is.
  A plan a coupon made free still needs a payment method, and its next payment is the whole price.
- **Receipt** is the latest one: `number`, `paidAt`, `refunded`, `amount` (what was really charged, 0 with a coupon of 100%), `currency` and
  `coupon`. `nextCoupon` is one that comes off the next payment. A free account keeps the receipt of a
  plan it had.

## Route

`POST /api/v1/admin/subscriptions/search`, Platform Admin only, `Cache-Control: no-store`. It is a
POST so that a name or an email is in no address and no log of addresses.

```json
{ "search": "huda", "type": "family", "page": 1, "limit": 8 }
```

All are optional. `search` (up to 100 characters) looks in the name and email, or is a whole id or receipt number, with
the search of Customers: letters in any case, and Arabic as it is written, without variants. `limit` is
at most 50. Anything else is a 400.

```json
{
  "status": "success",
  "totals": {
    "accounts": 3,
    "onPlan": 1,
    "types": { "free": 2, "starter": 0, "family": 1, "family_plus": 0, "custom": 0 }
  },
  "types": ["free", "starter", "family", "family_plus", "custom"],
  "names": { "starter": { "en": "Starter", "ar": "البداية" }, "…": {} },
  "items": [
    {
      "id": "665f1c2ab7e4d20012a3b4c5",
      "name": "Huda Khalil",
      "type": "family",
      "state": "active",
      "activated": { "at": "2026-02-14T09:00:00.000Z", "coupon": null },
      "paymentStartedAt": "2026-02-14T09:00:00.000Z",
      "nextPayment": { "at": "2026-12-14T09:00:00.000Z", "amount": 1900, "currency": "USD" },
      "pays": { "amount": 1900, "currency": "USD", "cycle": "monthly" },
      "method": { "provider": "card", "brand": "VISA", "label": "Visa •••• 1234" },
      "payer": { "type": "parent", "name": "Huda Khalil" },
      "receipt": {
        "number": "TK-2026-000042",
        "paidAt": "2026-11-14T09:00:00.000Z",
        "refunded": false
      }
    }
  ],
  "total": 1,
  "page": 1,
  "pages": 1,
  "timeZone": "Asia/Amman"
}
```

`totals` are the whole platform's, whatever the filters. Everything in one answer is read at one
moment, so the numbers agree. The last activated come first; everyone without a payment comes last, the
newest account first.

The answer has no email of the account, phone, address or PayPal id, and nothing about children. Viewing it is not audited, as for Customers: the audited lists are those with children.

With 10,000 parents and 3,300 plans an answer takes about 0.15 seconds on a laptop. No new index was
needed.

## Changing a parent's plan

Every route needs a Platform Admin. The two that change something also need the password
([confirmation](admin-reauthentication.md)).

| Route                          | Body                                    | What                                         |
| ------------------------------ | --------------------------------------- | -------------------------------------------- |
| `GET /admin/subscriptions/:id` | none                                    | the plan now, and `seen`                     |
| `POST …/:id/preview`           | `{ plan, months, seen }`                | until when, and what is paid then. No change |
| `POST …/:id/plan`              | `{ plan, months, seen }`                | changes the plan. Any plan, for any parent   |
| `POST …/:id/cancel`            | `{ when: "now" or "period_end", seen }` | cancels it                                   |

`:id` is the parent's account. `plan` is the choice of [subscription.md](subscription.md); a hidden plan can
be given too. `months` (0 to 24) is free time to add after the time that is open now. `seen` is the plan as
the admin saw it: when it changed since, the answer is 409 `stale`.

**Nothing is ever charged by a change.** What happens after the open time:

| The parent                                                        | After the change                                               |
| ----------------------------------------------------------------- | -------------------------------------------------------------- |
| Pays (active or trial, with a way to pay)                         | goes on paying, at the new plan's price, from the next payment |
| Cancelled, `months` 0                                             | stays cancelled, on the new plan until the same day            |
| Never paid, ended, overdue, paused, or cancelled with free months | `granted`: free until the last day, then it ends               |

- A `granted` plan is never charged, also when the family has a card saved. The parent can agree to go on
  paying after it (`POST /resume`), or buy another plan at its full price.
- Without open time `months` is needed: 409 `time_needed`.
- When the next payment gets higher, it is at least 7 days away: the open time is made longer if needed.
- When the parent changes the plan later, the credit is what was really paid (`paidCents`), not what the
  admin's plan is worth.
- Cancelling at once ends the plan on the spot, with no refund: that is made on PayPal's site. An overdue or
  paused plan always ends at once.
- 409 `payment_pending` while PayPal has not said how a payment ended.
- The parent is told in the app: `plan_changed`, `plan_cancelled` or `subscription_ended`. The first two are
  also sent by email.
- Audited as `subscription.plan_changed` and `subscription.cancelled`, with the plan before and after.

## Differences from the design

| Design                        | Here                                                               |
| ----------------------------- | ------------------------------------------------------------------ |
| Children and parents          | Parents only, as decided                                           |
| Free, Light, Premium, Pro     | Free and the plans that are sold: Starter, Family, Family+, Custom |
| Dinars                        | US dollars, the only currency the platform sells in                |
| A school pays                 | Schools do not exist on the platform                               |
| `U-30112`                     | The whole id of the account, as in Customers                       |
| "or check the service status" | Left out: there is no status page                                  |

## Decided

1. Parents only. A paused plan is free. "Payment activated" replaced "Profile activated" (December 2026).
2. The plan names, the prices and dollars stay as they are for now. The business decision is open.

Still to come: a designer's review of the fifth card, the note under a plan ("Payment overdue") and
the versions that were not designed.
