// Who was in a group session: a seat when it started, also one given back later.
export const wasSeated = (seat, session) =>
  !seat.cancelledAt || seat.cancelledAt > session.startsAt;

/** The same, as a filter of GroupEnrollment. */
export const seatedIn = (session) => ({
  sessionId: session._id,
  $or: [{ cancelledAt: null }, { cancelledAt: { $gt: session.startsAt } }],
});
