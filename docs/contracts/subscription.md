# Subscription contract: plans, PayPal, renewals, pausing and cancelling (v1)

- Owner: Osama (the API and the screens), Ola (the design: Tibyan kids, "Parent Dashboard", sections 12 and 12A).
- Status: proposed on 2026-12-16. **The prices are the design's own and not approved yet.** They start in one place, `apps/api/src/features/billing/services/plans.js`, and a platform admin can change them ([admin-plans.md](admin-plans.md)).
- Code: `apps/api/src/features/billing/services`, `subscriptionController.js`, and `apps/web/src/pages/dashboard/subscription`.

All routes are under `/api/v1/families/me/subscription`, for the signed-in parent only. Money is in US cents.

## How it works

- A parent saves one or more cards or PayPal accounts (at most 5). An account is approved on PayPal's own page. A card is typed into PayPal's own fields (frames) on our checkout. So no password or card number is ever sent to or kept by Tibyan.
- Cards go through the same PayPal account and the same vault. The bank's check (3-D Secure) is asked for where the law wants one. There are only these two ways to pay: a card, and PayPal.
- **Tibyan keeps the plan and its dates; PayPal only moves the money.** Each renewal is charged to the default account by a job in the API, every 5 minutes. PayPal's own "Subscriptions" product is not used, because it cannot do a credit for unused days, a pause with a date, or a change of account without a new approval.
- The app never sends a price. It sends the plan and the amount it showed (`expectedTodayCents`); the API works the amount out again and refuses if it is different.

## Routes

| Route                      | Body                                                           | What                                                                                                      |
| -------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `GET /`                    | none                                                           | the account: plan, next payment, saved accounts, billing details                                          |
| `GET /plans`               | none                                                           | the plans, the custom plan's rates and the billing cycles                                                 |
| `GET /payments`            | none                                                           | the payments, newest first, with their receipt numbers                                                    |
| `POST /quote`              | `{ plan, coupon? }`                                            | what a plan costs today, and the next payment. Changes nothing                                            |
| `POST /change`             | `{ plan, coupon?, requestId, expectedTodayCents }`             | starts, pays or changes the plan                                                                          |
| `POST /check-payment`      | none                                                           | asks PayPal about a payment that is still pending                                                         |
| `DELETE /pending-change`   | none                                                           | keeps the plan instead of moving to the smaller one                                                       |
| `POST /coupon`             | `{ coupon }`                                                   | a coupon off the next payment; possible while `takesCoupon` is true                                       |
| `DELETE /coupon`           | none                                                           | takes it off again, so it can be used another time                                                        |
| `POST /cancel`             | `{ reason, details }`                                          | cancels at the end of the paid time                                                                       |
| `POST /pause`              | `{ months }`, 1 to 3                                           | pauses from the end of the paid time                                                                      |
| `POST /resume`             | none                                                           | undoes a cancel or a pause that has not started                                                           |
| `POST /methods`            | `{ language, type }`, `type`: `paypal` (the default) or `card` | starts adding one. Answers `{ approveUrl }` on PayPal, or for a card `{ setupToken }` for PayPal's fields |
| `POST /methods/finish`     | none                                                           | saves the account or card, answers also its `methodId`                                                    |
| `PUT /methods/:id/default` | none                                                           | the account that pays                                                                                     |
| `DELETE /methods/:id`      | none                                                           | removes it, here and at PayPal                                                                            |
| `PUT /details`             | `{ name, email, street, city, country }`                       | who the receipts are for                                                                                  |

`plan` is `{ key, cycle }`: the `key` of a plan from `/plans` ([an admin can add and delete them](admin-plans.md)), `monthly` or `yearly`. A custom plan is `{ key: "custom", cycle, children, planets, oneToOne, groupSessions, teacherReview, levelUp }`, and can also be `six_months`. `planets` has the minutes a day of each picked planet, such as `{ "quran": 30 }`, in steps of 5; everything is [for each child](admin-plans.md#custom-plan). A custom plan from before this is paid again with `{ key: "custom", cycle }`.

One route is for anyone, without signing in: `GET /api/v1/plans`, for the landing page. It has what `GET /plans` has (`free`, `plans` and `cycles`), without the custom plan's rates.

`requestId` is a new UUID for each purchase. **After a lost answer, send the same one:** it is the same payment, never a second one. After a declined payment, send a new one.

A quote says whether there is a payment a coupon can lower (`takesCoupon`; the page then always asks for a code), and what one took off (`coupon`:
`{ code, percent, offCents }`, on the payment too). 409 `coupon_invalid` when it is wrong or not open, `coupon_not_yours`
when it is for families on another plan, `coupon_other_plan` when it takes nothing off this plan, `coupon_used` when the family used it before, and `coupon_used_up` when no more families can use it. A coupon of 100% needs no payment
today; the next one still needs a payment method ([the rules](admin-coupons.md)).

Every change answers with the whole account, as `GET /` does. `/change` adds `payment`.

`GET /` also has `cards`: `null` when cards are closed, or `{ clientId }`, PayPal's public id for its card fields (`null` in the mock). A saved method is `{ id, provider, label, brand, expiry, isDefault }`; `brand` ("VISA") and `expiry` ("2030-12") are a card's only.

In the mock, `POST /methods` also takes `testCard: { brand, last_digits, expiry }`, so a card typed into the test form shows as itself; its number never leaves the browser. The card ending in `0002` is always declined. With the real PayPal that answers 409 `test_only`.

PayPal sends the parent back to `/{language}/dashboard/subscription/paypal?result=approved` or `cancelled`.

## What a change does

| `quote.kind` | When                                                   | Paid today                                 |
| ------------ | ------------------------------------------------------ | ------------------------------------------ |
| `start`      | no plan                                                | the full price                             |
| `trial`      | no plan, and a free trial is on (`BILLING_TRIAL_DAYS`) | nothing                                    |
| `upgrade`    | a bigger plan, the same cycle                          | the difference, for the days that are left |
| `switch`     | a longer cycle                                         | the new price, less the unused days        |
| `scheduled`  | a smaller plan or a shorter cycle                      | nothing: it starts at the next payment     |
| `due`        | the last payment failed                                | the full price                             |
| `resume`     | the plan is paused                                     | the full price                             |

## Renewals

- `renewal_soon` is sent 7 days before every payment, also the monthly ones and the first after a trial, in the app and by email.
- The parent is emailed about every change, with the plan's name: subscribed, changed, renewed or active again (with the receipt), and trial started, a coming change, cancelled, paused, resumed and ended (without one). The subject never has the plan or an amount: a locked phone shows it.
- A renewal is at the price of that day. A higher price counts only when the family was told at least 7 days before (`plan_price_changing`, in the app and by email, from 14 days before). Otherwise the old price is paid once more.
- A failed renewal makes the plan `past_due`. The parent gets an email and `payment_failed`, and the API tries again 3 days later, twice. Choosing another account tries at once. Then the plan ends, with `subscription_ended`.
- A payment PayPal has not decided stays `pending` (`paymentPending: true`) and is asked about again. Nothing else can be bought until then.

`status` is `active`, `trialing`, `past_due`, `cancelled` (still open until `periodEnd`), `paused`, or `granted`: [an admin gave the plan](admin-subscriptions.md), it is free until `periodEnd` and then ends. `POST /resume` on a granted plan means the family agrees to pay from then on (409 `no_method` without a way to pay). With no plan, `subscription` is `null`.

## Errors

| Status | `error`                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------ |
| 409    | `price_changed`, `no_method`, `payment_pending`, `billing_busy`, `no_plan`, `not_active`         |
| 409    | `payment_needed`, `is_default`, `too_many_methods`, `setup_expired`, `not_approved`, `cards_off` |
| 502    | `paypal_unavailable`: it is not known what happened. Send the same `requestId` again             |
| 409    | `plan_hidden`: the plan is not sold any more                                                     |
| 503    | `payments_off`: `PAYPAL_MODE` is `off`                                                           |

## PayPal

- `PAYPAL_MODE`: `off` (the default), `mock` (a laptop only: nothing reaches PayPal), `sandbox` or `live`.
- The webhook is `POST /api/v1/webhooks/paypal`. Each event's signature is checked with PayPal before it is used. Refunds are made on PayPal's site; the webhook marks the payment.
  Each refund is kept with its amount and PayPal's time, and each payment with the mode it was made in, for
  [Revenue](admin-revenue.md).
- **The business account needs "Save payment methods".** PayPal does not offer it to merchants in every country: check it before going live.
- `PAYPAL_CARDS`: `on` or `off` (the default). The business account needs "Advanced Credit and Debit Card Payments", which PayPal approves. The mock always has cards, with a test form.

## Privacy

- PayPal's ids never leave the API. The app gets a short label, such as `sa•••@example.com` or `Visa •••• 1234`.
- The family's data export has its plan and payments. Deleting the account removes the PayPal accounts here and at PayPal, and takes the family's name off the payments, which are kept for the accounts.

## Not decided yet

1. The prices, the limits and the length of a free trial (0 days now).
2. Free access for families in low-income countries (security gate 16). Not built.
3. **What a family without a plan can open.** A platform admin sets it, as for every plan ([limits](admin-plans.md#limits)). There is no limit until then.
4. The refund policy and the tax on a receipt.
