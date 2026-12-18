// The only place account recovery gets a phone number or sends an SMS. The platform stores no
// verified phone number and has no approved SMS provider, so `ready` is false and recovery cannot
// pass its second step. To connect them, return the number ALREADY verified on the account from
// `find` (never one supplied during recovery) and send a purpose-specific message from `send`.
// There is deliberately no mock here and no setting that turns this on.
export const recoveryPhone = {
  ready: false,
  /** The verified number on this account (a user id) in international form, or null. */
  async find() {
    return null;
  },
  /** Sends `{ to, code }`. */
  async send() {
    throw new Error("No approved recovery SMS service is configured");
  },
};
