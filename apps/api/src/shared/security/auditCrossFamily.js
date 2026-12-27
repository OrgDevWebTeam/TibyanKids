import Child from "../../features/children/models/Child.js";
import { recordAudit } from "./audit.js";

/** Audits that a parent asked for another family's child; the caller still answers 404. */
export async function auditIfOtherFamily(req, childId) {
  try {
    // $eq makes sure the id is only ever compared as a value, never read as a query operator.
    const child = await Child.findOne({ _id: { $eq: childId } }).select("familyId");
    if (child && !child.familyId.equals(req.family._id)) {
      await recordAudit({
        actor: req.user,
        action: "access.denied",
        result: "denied",
        target: { type: "Child", id: child._id },
        meta: { reason: `${req.method} ${req.baseUrl}`.slice(0, 200) },
      });
    }
  } catch (error) {
    // A failed audit write must never change the answer the user gets.
    console.error("Failed to record audit event:", error.message);
  }
}
