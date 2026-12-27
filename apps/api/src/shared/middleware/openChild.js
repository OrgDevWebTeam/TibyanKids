// Children the plan has no place for are locked: nothing under /children/:id opens. After loadFamily.
import { assertChildOpen } from "../../features/billing/services/planLimits.js";

// What a parent can still do with a locked child: see the picture, end its logins, and take it away
const STILL_OPEN = new Set(["GET /photo", "DELETE /child-login", "PATCH /archive", "DELETE /"]);

/** Refuses a child the family's plan has no place for. */
export default async function openChild(req, _res, next) {
  // Another family's child is never in the list, so it stays the route's 404
  if (!STILL_OPEN.has(`${req.method} ${req.path}`))
    await assertChildOpen(req.params.id, req.family._id);
  next();
}
