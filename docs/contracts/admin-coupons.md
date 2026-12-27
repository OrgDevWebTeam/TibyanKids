# Platform Admin coupons

- Code: `apps/api/src/features/billing/services/coupons.js`, `apps/api/src/features/admin/controllers/adminCouponsController.js`,
  `apps/web/src/features/admin/pages/coupons-page.tsx`.

A coupon is a code that takes 1 to 100 percent off one payment, for the families and the plans it says. It is made, saved, turned off and deleted by
itself, apart from the plans.

## Routes

Platform Admin only, `Cache-Control: no-store`. Every POST needs [the password](admin-reauthentication.md) and is one
audit event.

- `GET /api/v1/admin/coupons`: `coupons`, `plans` (what a coupon can take something off), `holders` (who it can be for), `limits`, `currency` and `timeZone`. Each coupon has `money`: `{ payments, free, off, charged }`,
  what its payments came to, less refunds. `used` also has the families that keep it for their next payment.
- `POST /api/v1/admin/coupons`: `{ code, percent, plans, holders, startsOn, duration, maxFamilies }`. 409 `code_taken`.
  - `plans`: the plans it takes something off. Empty is all plans.
  - `holders`: who can use it, by the plan a family has now. `free` is a family without a plan. Empty is every family.
    `{ holders: ["family"], plans: ["family_plus"] }` lets families on Family move up to Family+ for less.
  - `startsOn`: a day in the platform's time zone, or null for now.
  - `duration`: `{ count, unit }` with `day`, `week`, `month` or `year`, or null for no end. It is how long the coupon
    can be used, not how many months are cheaper.
  - `maxFamilies`: how many families can use it, or null for any number.
- `POST /api/v1/admin/coupons/:id/turn-off`, `/turn-on` and `/delete`. A used coupon cannot be deleted: 409
  `coupon_in_use`.

## States

| `state`     | When                               |
| ----------- | ---------------------------------- |
| `off`       | An admin turned it off             |
| `expired`   | Its time is over                   |
| `used_up`   | `maxFamilies` families used it     |
| `scheduled` | Its start day is still to come     |
| `live`      | None of these: a parent can use it |

## Use

Once for each family. The code is never in the parents' plans. It is typed:

- **When a plan is bought or made bigger** (`start`, `trial`, `upgrade` and `switch` in
  [a quote](subscription.md#what-a-change-does)). It comes off what is paid today; with a free trial, off the payment
  after it. At 100% PayPal is not asked. The family still
  gets a payment of 0 with a receipt, and Revenue does not count it.
- **For the next payment** of the plan the family has, or of the smaller one it moves to: `POST …/subscription/coupon`.
  It is kept in the subscription. When the plan changes or ends first, or the parent removes it, the family gets it
  back and can use it another time. A cancelled plan takes one too: it waits until the parent resumes.

A receipt, also the one by email, says the price before the coupon, the coupon and what was paid.

The payments after it are at the full price. A later change never gives back more than what was really paid.
