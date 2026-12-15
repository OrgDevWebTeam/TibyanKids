// The consent pop-up opens by itself only on the dashboard's first visit after the account is
// created (Osama, 14/12); later, "Review and accept" on the parent profile opens it. The account
// counts as created when its email code is accepted. Kept in memory, like the session's own
// answer: a reload or a later sign-in does not ask again.

let newAccount: string | undefined;

/** The account was just created in this tab. */
export function markNewAccount(userId: string) {
  newAccount = userId;
}

/** True for the account created in this tab, until the parent answers the pop-up. */
export function isNewAccount(userId: string): boolean {
  return newAccount === userId;
}

/** The parent answered: the pop-up does not open by itself again. */
export function forgetNewAccount() {
  newAccount = undefined;
}
