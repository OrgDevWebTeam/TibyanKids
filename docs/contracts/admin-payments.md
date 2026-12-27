# Platform Admin payment account

- Code: `apps/api/src/features/billing/services/paymentAccount.js`, `apps/api/src/features/admin/controllers/adminPaymentsController.js`,
  `apps/web/src/features/admin/components/payment-account.tsx` (the Payments section of Settings).

The company's own PayPal business account. What parents pay goes to its balance, less PayPal's fees. The
company moves it to its bank from PayPal: the app has no bank account and never pays anything out. So the page has no field for
an IBAN, which would change nothing. It says where in PayPal it goes, and `bankAdded` is an admin saying that it is there.

## What the company needs

1. A verified PayPal Business account, with the company's bank account added in PayPal.
2. A Live app in PayPal's developer page, with saving payment methods (Vault) on. Without it no plan can renew.
3. That app's Client ID and Secret, entered in Settings on the staging or live site.
4. For cards: PayPal's approval for "Advanced Credit and Debit Card Payments".

## Routes

Platform Admin only, `Cache-Control: no-store`.

- `GET /api/v1/admin/payments`: `version`, `mode`, `modes`, `clientId`, `hasSecret`, `hasWebhook`, `cards`, `company`, `bankAdded` and
  `savedMethods` (families with a saved card or account). The secret is never in an answer.
- `POST /api/v1/admin/payments/check`: asks PayPal whether it knows the keys, and lets the account save payment
  methods and, with `cards`, take cards. Nothing is saved.
- `POST /api/v1/admin/payments`: saves, with [the password](admin-reauthentication.md).

Both take `{ version, mode, clientId, clientSecret, cards, webhookUrl, company, bankAdded }`. The last two stay as they are
when they are left out. `company` is `{ name, registrationNumber, taxNumber, address, email }`, each of them or null: once it
has a name, it is copied to every new payment (`seller`), and is on the receipt and its email. `clientSecret: null` keeps the saved one,
only with the same client id. `webhookUrl` is this API's `/api/v1/webhooks/paypal`: the API makes the webhook
at PayPal itself, or uses the one already there. Only a development server may leave it out.

| Status | `error`              | When                                                             |
| ------ | -------------------- | ---------------------------------------------------------------- |
| 400    | `keys_missing`       | No client id, or no secret for it                                |
| 400    | `paypal_refused`     | PayPal does not know the keys                                    |
| 400    | `vault_off`          | PayPal does not let the account save payment methods             |
| 400    | `cards_refused`      | PayPal does not let it take cards                                |
| 400    | `webhook_missing`    | No https address for PayPal's messages                           |
| 400    | `webhook_refused`    | PayPal did not take the address                                  |
| 409    | `stale`              | Somebody saved since that `version`                              |
| 409    | `payment_pending`    | A payment is not settled, and only the old account knows its end |
| 502    | `paypal_unavailable` | PayPal did not answer                                            |

## Rules

- **Kinds of money.** Production has `off` and `live`, staging `off`, `sandbox` and `live`, development `off`, `mock` and
  `sandbox`. Real money on staging is for the last tests before the launch: a card used there is really charged, also
  on a test account, and its plan renews. The page says so. A laptop never has real money.
- **What counts.** The saved account, once there is one. Until then the `PAYPAL_` variables of the server.
  Every server uses a change from its next request that can move money, and the billing job from its next run.
- **The secret** is encrypted (AES-256-GCM) with a key made from `JWT_SECRET`. After a new `JWT_SECRET` it cannot
  be read, payments are off, and the secret has to be entered again.
- **Another account.** Saved cards and PayPal accounts belong to one business account. With another one, each
  family has to add its own again, or its next payment fails. The page says how many. PayPal's messages
  about the old account, such as a refund made there later, are not taken any more.
- **Audit:** one `payments.updated` for each changed value. Never the secret, and only the end of the client id.
