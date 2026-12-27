import ConsentRecord from "../../features/accounts/models/ConsentRecord.js";
import AppError from "../AppError.js";
import Child from "../../features/children/models/Child.js";
import { auditIfOtherFamily } from "./auditCrossFamily.js";

export async function activeChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id)))
    throw new AppError(403, "Active consent is required");
  return child;
}

// The child in the URL (:id) if it belongs to the parent's family and is not archived.
// The same "not found" for a missing child and another family's child.
// Another family's child is also written to the audit log (matrix rule 6).
export async function findMyChild(req, { includePhoto = false } = {}) {
  const query = Child.findOwned(req.params.id, req.family._id).where("status").ne("archived");

  if (includePhoto) {
    query.select("+photoKey");
  }

  const child = await query;

  if (!child) await auditIfOtherFamily(req, req.params.id);

  return child;
}
