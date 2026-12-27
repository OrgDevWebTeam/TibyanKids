import { assertChildOpen } from "../../features/billing/services/planLimits.js";
import Child from "../../features/children/models/Child.js";
import AppError from "../AppError.js";
import { auditIfOtherFamily } from "./auditCrossFamily.js";

/** Puts the family's child on the request; another family's gets 404 and is audited. */
export async function findChildInFamily(req, childId) {
  // $eq makes sure the id is only ever compared as a value, never read as a query operator.
  const child = await Child.findOne({
    _id: { $eq: String(childId) },
    familyId: req.family._id,
    status: { $ne: "archived" },
  });

  if (!child) {
    await auditIfOtherFamily(req, childId);
    throw new AppError(404, "Child not found");
  }
  await assertChildOpen(child._id, child.familyId);
  return child;
}
