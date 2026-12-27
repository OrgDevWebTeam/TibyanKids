// Who was in a group session: the children with a seat when it started. A seat given back after the
// start, or when the assignment ended later, was still used.
export const wasSeated = (seat, session) =>
  !seat.cancelledAt || seat.cancelledAt > session.startsAt;

/** The same, as a filter of GroupEnrollment. */
export const seatedIn = (session) => ({
  sessionId: session._id,
  $or: [{ cancelledAt: null }, { cancelledAt: { $gt: session.startsAt } }],
});
