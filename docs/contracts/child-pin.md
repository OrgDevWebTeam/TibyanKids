# Child PIN contract (v1.0)

The child types a 4-digit PIN to open their world on a shared device (FR-AUTH-002). Every child has
one from the start (2026-12-30): the parent sets it on Add child, and can change it but not remove it.

## Routes

All for the child's own parent only: another family gets 404, staff get 403.

| Route                           | Body                          | Answer                                                                                        |
| ------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------- |
| `POST /children`                | the child's details and `pin` | 201 `{ child }`, with `hasPin: true`                                                          |
| `GET /children/:id/pin`         | none                          | `{ hasPin, pin }`: `pin` is null for one set before it could be shown                         |
| `PUT /children/:id/pin`         | `{ pin }`                     | `{ hasPin: true }`. Also ends a lock and the count of wrong tries                             |
| `POST /children/:id/pin/verify` | `{ pin }`                     | `{ ok: true }`, or 400 `invalid_pin` with `attemptsLeft`, 423 `pin_locked`, 409 `pin_not_set` |

- `pin` is exactly 4 digits, as text: `"0427"` keeps its zero. Anything else is 400.
- `DELETE /children/:id/pin` is gone (404): a child is never without a PIN.
- 5 wrong tries lock the PIN for a while (423), and the lock is audited once (`child.pin_locked`).
  A new PIN is audited as `child.pin_changed`.
- The PIN is stored as a bcrypt hash, plus a sealed copy so the parent can read it on Child Profile.
  Neither ever leaves the API, and `PATCH /children/:id` cannot set them.

## The screens

- **Add child:** step 1 the details, step 2 the PIN, typed twice. Nothing is saved before step 2.
- **The child's PIN screen:** "Forgot your PIN?" asks for the parent's password (the parent gate),
  then for a new PIN, typed twice; once it is saved the child's world opens. A child from before
  this rule with no PIN shows "Set PIN" in its place.
- **Back:** the PIN screen and the sign-in page are left out of the history. In child mode the
  family's pages send the child back to Today, so Back never skips the parent gate.

## Decisions

1. **The PIN is required, and set on Add child** (Mousa, 2026-12-30). Ola drew no screen for it.
2. **A forgotten PIN is reset by the parent, on the PIN screen, with their password** (Mousa,
   2026-12-30).
