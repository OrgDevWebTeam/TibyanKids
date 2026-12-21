# Platform Admin subscriptions

- Code: `apps/api/src/billing/accountTypes.js` (the definitions, which Revenue will use too),
  `apps/api/src/controllers/adminSubscriptionsController.js`,
  `apps/web/src/pages/admin/subscriptions-page.tsx`.

Who is on which plan, to read only. It uses the plans and payments of
[subscription.md](subscription.md) and changes none of them.

**It lists parents only.** There are no child rows, names or counts in the API, the page or here.

## Definitions

- **Account:** one parent (`role: "parent"`), also one who is suspended or has not verified their
  email, as in Customers. Staff are not accounts. A deleted parent is gone. The platform does not mark
  test accounts, so they are counted.
- **Account type:** the plan the account has now: `free`, `starter`, `family`, `family_plus` or
  `custom`. A plan belongs to the family and a family has one parent, so each account has one type.
- **On a plan:** any type but free. Free and on a plan together are always all accounts. It is not
  called "paid", because a trial and an overdue plan are in it.
- **Payment activated:** the day the payments of the plan began (`paymentStartedAt`): the last payment
  that started a plan, or, after a free trial, the first payment. A renewal or a change of plan does
  not move it. It is null for a free or paused account and during a free trial. The day is in the
  platform's time zone.

| Subscription                    | Type     | `state`     |
| ------------------------------- | -------- | ----------- |
| None, or ended                  | free     | null        |
| Active                          | its plan | `active`    |
| Free trial                      | its plan | `trialing`  |
| A payment failed, being retried | its plan | `past_due`  |
| Cancelled, paid time left       | its plan | `cancelled` |
| Cancelled, paid time over       | free     | null        |
| Paused                          | free     | `paused`    |

These follow the parent's own page and the billing job: a paused plan has no payments and no lessons.
Complimentary plans do not exist. Who has paid is another question, and Revenue answers it from the
payments themselves.

## Amounts and payers

- **Pays** is what one payment takes, as it was agreed when the plan was bought
  (`subscription.plan.priceCents`), for its own period: a month, 6 months or a year. A later change of
  the prices does not change it, and a yearly amount is never shown as a monthly one.
- Amounts are whole numbers of the currency's smallest unit. The page shows decimals only when the
  amount is not whole, and knows how many each currency has, such as three for the dinar.
- The platform sells in **US dollars** only, so free is `$0`.
- A missing amount is `null` and shown as unavailable.
- **Paid by** is `method`, what the next payment is taken from: `provider` (`card`, `paypal`,
  `google_pay`, `apple_pay`), the card's `brand`, and `label` as it was saved: `Visa •••• 1234`, or
  `sa•••@example.com` for PayPal. The platform never has a full card number. A plan with no saved
  account has no known method: `null`.
- `payer` is the name in the billing details, else the parent's. The page shows it only when it is not
  the parent's own name.
- **Receipt** is the latest one: `number`, `paidAt` and `refunded`. A free account keeps the receipt of a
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
  "items": [
    {
      "id": "665f1c2ab7e4d20012a3b4c5",
      "name": "Huda Khalil",
      "type": "family",
      "state": "active",
      "paymentStartedAt": "2026-02-14T09:00:00.000Z",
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
moment, so the numbers agree. The last to start paying come first; everyone without a payment comes last, the
newest account first.

The answer has no email of the account, phone, address or PayPal id, and nothing about children. Viewing it is not audited, as for Customers: the audited lists are those with children.

With 10,000 parents and 3,300 plans an answer takes about 0.15 seconds on a laptop. No new index was
needed.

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
