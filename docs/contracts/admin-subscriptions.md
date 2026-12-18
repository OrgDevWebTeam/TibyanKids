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
- **Paid account:** any type but free. Free and paid together are always all accounts.
- **Profile activated:** when the parent verified their email, which is when they can first use the
  account. The day is in the platform's time zone.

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
Complimentary plans do not exist. **For Revenue:** a paid account is one that has a plan, and not one
that paid. A trial pays nothing yet, and an overdue plan is waiting for its money.

## Amounts and payers

- **Pays** is what one payment takes, as it was agreed when the plan was bought
  (`subscription.plan.priceCents`), for its own period: a month, 6 months or a year. A later change of
  the prices does not change it, and a yearly amount is never shown as a monthly one.
- Amounts are whole numbers of the currency's smallest unit. The page shows decimals only when the
  amount is not whole, and knows how many each currency has, such as three for the dinar.
- The platform sells in **US dollars** only, so free is `$0`.
- A missing amount is `null` and shown as unavailable.
- **Paid by** is the name in the billing details, else the parent's. Only the signed-in parent can buy
  a plan, with their own PayPal account. A plan with no saved account has no known payer: `null`.

## Route

`POST /api/v1/admin/subscriptions/search`, Platform Admin only, `Cache-Control: no-store`. It is a
POST so that a name or an email is in no address and no log of addresses.

```json
{ "search": "huda", "type": "family", "page": 1, "limit": 8 }
```

All are optional. `search` (up to 100 characters) looks in the name and email, or is a whole id, with
the search of Customers: letters in any case, and Arabic as it is written, without variants. `limit` is
at most 50. Anything else is a 400.

```json
{
  "status": "success",
  "totals": {
    "accounts": 3,
    "paid": 1,
    "types": { "free": 2, "starter": 0, "family": 1, "family_plus": 0, "custom": 0 }
  },
  "types": ["free", "starter", "family", "family_plus", "custom"],
  "items": [
    {
      "id": "665f1c2ab7e4d20012a3b4c5",
      "name": "Huda Khalil",
      "type": "family",
      "state": "active",
      "activatedAt": "2026-02-14T09:00:00.000Z",
      "pays": { "amount": 1900, "currency": "USD", "cycle": "monthly" },
      "payer": { "type": "parent", "name": "Huda Khalil" }
    }
  ],
  "total": 1,
  "page": 1,
  "pages": 1,
  "timeZone": "Asia/Amman"
}
```

`totals` are the whole platform's, whatever the filters. Everything in one answer is read at one
moment, so the numbers agree. The last activated come first, then by id; not activated come last.

The answer has no email, phone, address, saved payment account or PayPal id, and nothing about
children. Viewing it is not audited, as for Customers: the audited lists are those with children.

With 10,000 parents and 3,300 plans an answer takes about 0.15 seconds on a laptop. No new index was
needed.

## Differences from the design

| Design                        | Here                                                                |
| ----------------------------- | ------------------------------------------------------------------- |
| Children and parents          | Parents only, as decided                                            |
| Free, Light, Premium, Pro     | Free and the plans that are sold: Starter, Family, Family+, Custom  |
| Dinars                        | US dollars, the only currency the platform sells in                 |
| A school pays                 | Schools do not exist on the platform                                |
| `U-30112`                     | The end of the account's id, as in Customers. It opens to all of it |
| "or check the service status" | Left out: there is no status page                                   |

## To approve

1. The definitions above, above all that a paused plan counts as free and a trial as paid.
2. Whether the plans should become Light, Premium and Pro, in dinars. The prices in
   `apps/api/src/billing/plans.js` are not approved yet either.
3. A designer's review of the fifth card, the note under a plan ("Payment overdue"), and the versions
   that were not designed.
